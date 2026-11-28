const fs = require('fs');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const { app, BrowserWindow, dialog, ipcMain, Menu, Notification, Tray, nativeImage } = require('electron');
const { autoUpdater } = require('electron-updater');

const emDesenvolvimento = Boolean(process.env.ELECTRON_START_URL);
const NOME_APP = 'Gestão de Boletos Cemavi';
const APP_ID = 'com.matheustheis.gestao-boletos';
const ICONE_APP = path.join(__dirname, 'icone.png');

// O Electron deriva a pasta de dados (onde ficam as planilhas no app
// instalado) do productName. Ele mudou de "Gestao de Boletos" para
// "Gestão de Boletos Cemavi"; fixar a pasta antiga evita que o app abra
// sem as planilhas de quem ja usa o sistema.
if (app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Gestao de Boletos'));
}
app.setName(NOME_APP);
// Faz os avisos do Windows mostrarem o nome e o icone do app (e nao "Electron").
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}
const HOST_SERVIDOR = '127.0.0.1';
const PORTA_INICIAL = 3001;
const TIMEOUT_HEALTHCHECK = 30000;
const INTERVALO_HEALTHCHECK = 500;

let janelaPrincipal = null;
let processoServidor = null;
let portaServidor = PORTA_INICIAL;
let encerrandoAplicacao = false;
let bandeja = null;
// true quando o usuario escolheu "Sair" (na bandeja) ou o instalador pediu para fechar.
let saindoDeVerdade = false;

const ARG_INICIADO_COM_WINDOWS = '--iniciado-com-windows';
const iniciadoComWindows = process.argv.includes(ARG_INICIADO_COM_WINDOWS);
const INTERVALO_NOTIFICACOES_MS = 20000;
const INTERVALO_BUSCA_ATUALIZACAO_MS = 6 * 60 * 60 * 1000;

function logElectron(mensagem, extra) {
  if (extra !== undefined) {
    console.log(`[electron] ${mensagem}`, extra);
    return;
  }

  console.log(`[electron] ${mensagem}`);
}

function logErroElectron(mensagem, erro) {
  console.error(`[electron] ${mensagem}`, erro);
}

function obterRaizProjeto() {
  return app.isPackaged ? app.getAppPath() : path.join(__dirname, '..');
}

function obterCaminhoServidor() {
  if (emDesenvolvimento) {
    return path.join(obterRaizProjeto(), 'server', 'src', 'index.ts');
  }

  return path.join(obterRaizProjeto(), 'server', 'dist', 'index.js');
}

function obterDiretorioServidor() {
  return app.isPackaged
    ? process.resourcesPath
    : path.join(obterRaizProjeto(), 'server');
}

function obterDiretorioBoletos() {
  if (!app.isPackaged) {
    return path.join(obterRaizProjeto(), 'boletos');
  }

  const diretorioOrigem = path.join(process.resourcesPath, 'boletos');
  const diretorioGravavel = path.join(app.getPath('userData'), 'boletos');

  if (!fs.existsSync(diretorioGravavel)) {
    fs.mkdirSync(diretorioGravavel, { recursive: true });
  }

  const possuiArquivos = fs.readdirSync(diretorioGravavel).some(arquivo => arquivo.toLowerCase().endsWith('.xlsx'));
  if (!possuiArquivos) {
    logElectron(`Copiando boletos iniciais para pasta gravavel: ${diretorioGravavel}`);
    fs.cpSync(diretorioOrigem, diretorioGravavel, { recursive: true });
  }

  return diretorioGravavel;
}

function obterUrlRenderer() {
  const apiBase = encodeURIComponent(`http://${HOST_SERVIDOR}:${portaServidor}`);
  const urlBase = emDesenvolvimento
    ? process.env.ELECTRON_START_URL
    : `file://${path.join(obterRaizProjeto(), 'client', 'dist', 'index.html')}`;

  return `${urlBase}${urlBase.includes('?') ? '&' : '?'}apiBase=${apiBase}`;
}

function portaDisponivel(porta) {
  return new Promise((resolve, reject) => {
    const servidorTeste = net.createServer();

    servidorTeste.once('error', erro => {
      if (erro.code === 'EADDRINUSE') {
        resolve(false);
        return;
      }

      reject(erro);
    });

    servidorTeste.once('listening', () => {
      servidorTeste.close(() => resolve(true));
    });

    servidorTeste.listen(porta, HOST_SERVIDOR);
  });
}

async function encontrarPortaLivre(portaInicial) {
  for (let porta = portaInicial; porta < portaInicial + 20; porta += 1) {
    if (await portaDisponivel(porta)) {
      return porta;
    }
  }

  throw new Error(`Nenhuma porta livre encontrada a partir de ${portaInicial}`);
}

function aguardarBackend() {
  const inicio = Date.now();

  return new Promise((resolve, reject) => {
    const tentar = () => {
      if (!processoServidor) {
        reject(new Error('Processo do backend nao foi criado.'));
        return;
      }

      if (processoServidor.exitCode !== null) {
        reject(new Error(`Backend encerrou antes do health check. Codigo: ${processoServidor.exitCode}`));
        return;
      }

      const requisicao = http.get(
        {
          hostname: HOST_SERVIDOR,
          port: portaServidor,
          path: '/health',
          timeout: 2000,
        },
        resposta => {
          resposta.resume();

          if (resposta.statusCode === 200) {
            logElectron(`Backend respondeu em http://${HOST_SERVIDOR}:${portaServidor}/health`);
            resolve();
            return;
          }

          if (Date.now() - inicio >= TIMEOUT_HEALTHCHECK) {
            reject(new Error(`Health check respondeu com status ${resposta.statusCode}`));
            return;
          }

          setTimeout(tentar, INTERVALO_HEALTHCHECK);
        }
      );

      requisicao.on('timeout', () => {
        requisicao.destroy(new Error('Timeout no health check'));
      });

      requisicao.on('error', erro => {
        if (Date.now() - inicio >= TIMEOUT_HEALTHCHECK) {
          reject(erro);
          return;
        }

        setTimeout(tentar, INTERVALO_HEALTHCHECK);
      });
    };

    tentar();
  });
}

async function iniciarServidor() {
  portaServidor = await encontrarPortaLivre(PORTA_INICIAL);

  const caminhoServidor = obterCaminhoServidor();
  const diretorioServidor = obterDiretorioServidor();
  const diretorioBoletos = obterDiretorioBoletos();
  const ambienteFilho = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    HOST: HOST_SERVIDOR,
    PORT: String(portaServidor),
    BOLETOS_DIR: diretorioBoletos,
  };

  let args = [];

  if (emDesenvolvimento) {
    const caminhoTsx = require.resolve('tsx/cli', {
      paths: [obterRaizProjeto()],
    });
    args = [caminhoTsx, caminhoServidor];
    logElectron(`Iniciando backend em desenvolvimento: ${caminhoServidor}`);
  } else {
    ambienteFilho.NODE_ENV = 'production';
    args = [caminhoServidor];
    logElectron(`Iniciando backend empacotado: ${caminhoServidor}`);
  }

  logElectron(`Diretorio dos boletos: ${diretorioBoletos}`);
  logElectron(`Porta selecionada para o backend: ${portaServidor}`);

  processoServidor = spawn(process.execPath, args, {
    cwd: diretorioServidor,
    env: ambienteFilho,
    stdio: 'inherit',
    windowsHide: true,
  });

  processoServidor.on('spawn', () => {
    logElectron(`Backend iniciado com PID ${processoServidor.pid}`);
  });

  processoServidor.on('error', erro => {
    logErroElectron('Erro ao iniciar backend:', erro);
  });

  processoServidor.on('close', (codigo, sinal) => {
    logElectron(`Backend encerrado. code=${codigo} signal=${sinal || 'none'}`);

    if (!encerrandoAplicacao) {
      dialog.showErrorBox(
        'Backend encerrado',
        `O servico interno foi encerrado inesperadamente.\n\nCodigo: ${codigo}\nSinal: ${sinal || 'nenhum'}`
      );
    }
  });

  await aguardarBackend();
}

function encerrarServidor() {
  if (!processoServidor || processoServidor.killed) {
    return;
  }

  encerrandoAplicacao = true;
  logElectron(`Encerrando backend (PID ${processoServidor.pid})`);
  processoServidor.kill();
}

function criarJanela({ mostrar = true } = {}) {
  janelaPrincipal = new BrowserWindow({
    show: mostrar,
    icon: ICONE_APP,
    width: 1600,
    height: 1000,
    minWidth: 1200,
    minHeight: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    title: NOME_APP,
    backgroundColor: '#FAF7F7',
  });

  const urlInicial = obterUrlRenderer();
  logElectron(`Carregando interface: ${urlInicial}`);
  janelaPrincipal.loadURL(urlInicial);

  if (emDesenvolvimento) {
    janelaPrincipal.webContents.openDevTools();
  }

  // Fechar a janela so esconde: o app continua na bandeja monitorando as pastas.
  janelaPrincipal.on('close', evento => {
    if (saindoDeVerdade) return;
    evento.preventDefault();
    janelaPrincipal.hide();
    avisarPrimeiraVezNaBandeja();
  });

  janelaPrincipal.on('closed', () => {
    janelaPrincipal = null;
  });

  janelaPrincipal.setMenuBarVisibility(false);
}

// Evita duas copias rodando (ex.: abriu pelo atalho com o app ja na bandeja):
// a segunda so traz a janela da primeira para frente.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
app.on('second-instance', () => mostrarJanela());

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;

function enviarStatusAtualizacao(canal, dados) {
  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) {
    janelaPrincipal.webContents.send(canal, dados);
  }
}

autoUpdater.on('checking-for-update', () => {
  logElectron('Verificando atualizacoes...');
  enviarStatusAtualizacao('atualizacao:verificando');
});

autoUpdater.on('update-available', info => {
  logElectron('Atualizacao disponivel:', info.version);
  enviarStatusAtualizacao('atualizacao:disponivel', { versao: info.version });
  autoUpdater.downloadUpdate().catch(erro => {
    logErroElectron('Erro ao baixar atualizacao:', erro);
    enviarStatusAtualizacao('atualizacao:erro', { mensagem: erro.message });
  });
});

autoUpdater.on('update-not-available', () => {
  logElectron('Nenhuma atualizacao disponivel.');
  enviarStatusAtualizacao('atualizacao:indisponivel');
});

autoUpdater.on('download-progress', progresso => {
  enviarStatusAtualizacao('atualizacao:progresso', { percentual: progresso.percent });
});

autoUpdater.on('update-downloaded', info => {
  logElectron('Atualizacao baixada:', info.version);
  enviarStatusAtualizacao('atualizacao:baixada', { versao: info.version });
});

autoUpdater.on('error', erro => {
  logErroElectron('Erro no auto-updater:', erro);
  enviarStatusAtualizacao('atualizacao:erro', { mensagem: erro.message });
});

ipcMain.handle('atualizacao:verificar', async () => {
  if (emDesenvolvimento || !app.isPackaged) {
    enviarStatusAtualizacao('atualizacao:indisponivel');
    return { ignorado: true };
  }

  try {
    await autoUpdater.checkForUpdates();
    return { ignorado: false };
  } catch (erro) {
    logErroElectron('Erro ao verificar atualizacoes:', erro);
    enviarStatusAtualizacao('atualizacao:erro', { mensagem: erro.message });
    return { ignorado: false, erro: erro.message };
  }
});

ipcMain.handle('atualizacao:instalar', () => {
  saindoDeVerdade = true;
  autoUpdater.quitAndInstall();
});

ipcMain.handle('atualizacao:versao-atual', () => app.getVersion());

// ---------------------------------------------------------------------------
// Bandeja do sistema, inicializacao com o Windows e avisos de importacao
// ---------------------------------------------------------------------------

function mostrarJanela() {
  if (!janelaPrincipal) {
    criarJanela();
    return;
  }
  if (janelaPrincipal.isMinimized()) janelaPrincipal.restore();
  janelaPrincipal.show();
  janelaPrincipal.focus();
}

function sairDoAplicativo() {
  saindoDeVerdade = true;
  app.quit();
}

let avisoBandejaMostrado = false;
function avisarPrimeiraVezNaBandeja() {
  if (avisoBandejaMostrado || !Notification.isSupported()) return;
  avisoBandejaMostrado = true;
  new Notification({
    icon: ICONE_APP,
    title: `${NOME_APP} continua aberto`,
    body: 'O sistema segue monitorando as pastas na bandeja. Para fechar de vez, clique com o botao direito no icone e escolha Sair.',
  }).show();
}

// No modo portable o processo roda de uma pasta temporaria; o caminho que
// deve ir para a inicializacao do Windows e o do .exe original.
function caminhoExecutavelParaInicializacao() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function inicializacaoComWindowsDisponivel() {
  return app.isPackaged && process.platform === 'win32';
}

function obterInicializacaoComWindows() {
  if (!inicializacaoComWindowsDisponivel()) {
    return { disponivel: false, ativo: false };
  }
  const config = app.getLoginItemSettings({
    path: caminhoExecutavelParaInicializacao(),
    args: [ARG_INICIADO_COM_WINDOWS],
  });
  return { disponivel: true, ativo: Boolean(config.openAtLogin) };
}

function definirInicializacaoComWindows(ativo) {
  if (!inicializacaoComWindowsDisponivel()) {
    return obterInicializacaoComWindows();
  }
  app.setLoginItemSettings({
    openAtLogin: Boolean(ativo),
    path: caminhoExecutavelParaInicializacao(),
    args: [ARG_INICIADO_COM_WINDOWS],
  });
  atualizarMenuBandeja();
  return obterInicializacaoComWindows();
}

function atualizarMenuBandeja() {
  if (!bandeja) return;
  const inicializacao = obterInicializacaoComWindows();
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Abrir ${NOME_APP}`, click: mostrarJanela },
      {
        label: 'Verificar pastas agora',
        click: () => {
          requisicaoBackend('POST', '/api/monitoramento/verificar')
            .then(verificarNovasImportacoes)
            .catch(erro => logErroElectron('Erro ao verificar pastas:', erro));
        },
      },
      { type: 'separator' },
      {
        label: 'Iniciar com o Windows',
        type: 'checkbox',
        checked: inicializacao.ativo,
        enabled: inicializacao.disponivel,
        click: item => definirInicializacaoComWindows(item.checked),
      },
      { type: 'separator' },
      { label: 'Sair', click: sairDoAplicativo },
    ])
  );
}

function criarBandeja() {
  // Versoes desenhadas para 16 e 32 px (telas com zoom de 200%), mais nitidas
  // do que reduzir o icone grande.
  const icone = nativeImage.createFromPath(path.join(__dirname, 'bandeja-16.png'));
  icone.addRepresentation({
    scaleFactor: 2,
    buffer: fs.readFileSync(path.join(__dirname, 'bandeja-32.png')),
  });
  bandeja = new Tray(icone);
  bandeja.setToolTip(`${NOME_APP} - monitorando pastas`);
  bandeja.on('click', mostrarJanela);
  atualizarMenuBandeja();
}

function requisicaoBackend(metodo, caminho) {
  return new Promise((resolve, reject) => {
    const requisicao = http.request(
      { hostname: HOST_SERVIDOR, port: portaServidor, path: caminho, method: metodo, timeout: 120000 },
      resposta => {
        let corpo = '';
        resposta.setEncoding('utf8');
        resposta.on('data', parte => {
          corpo += parte;
        });
        resposta.on('end', () => {
          try {
            resolve(JSON.parse(corpo || '{}'));
          } catch (erro) {
            reject(erro);
          }
        });
      }
    );
    requisicao.on('timeout', () => requisicao.destroy(new Error('Timeout')));
    requisicao.on('error', reject);
    requisicao.end();
  });
}

// Le o historico do monitoramento e mostra um aviso do Windows para cada
// arquivo importado desde a ultima consulta (funciona com a janela fechada).
const eventosJaNotificados = new Set();
async function verificarNovasImportacoes() {
  try {
    const status = await requisicaoBackend('GET', '/api/monitoramento');
    const historico = Array.isArray(status.historico) ? status.historico : [];
    const novos = historico.filter(evento => !eventosJaNotificados.has(evento.id)).reverse();
    novos.forEach(evento => eventosJaNotificados.add(evento.id));

    if (!Notification.isSupported()) return;
    // Mostra no maximo 3 avisos por vez para nao inundar a tela.
    for (const evento of novos.slice(-3)) {
      const aviso = new Notification({
        icon: ICONE_APP,
        title: evento.sucesso ? `Arquivo lido: ${evento.arquivo}` : `Falha ao ler: ${evento.arquivo}`,
        body: evento.mensagem,
      });
      aviso.on('click', mostrarJanela);
      aviso.show();
    }
  } catch (erro) {
    logErroElectron('Erro ao consultar monitoramento:', erro);
  }
}

ipcMain.handle('sistema:escolher-pasta', async () => {
  const resultado = await dialog.showOpenDialog(janelaPrincipal, {
    title: 'Escolha a pasta para monitorar',
    properties: ['openDirectory'],
  });
  return resultado.canceled ? null : resultado.filePaths[0] || null;
});

ipcMain.handle('sistema:obter-inicializacao', () => obterInicializacaoComWindows());
ipcMain.handle('sistema:definir-inicializacao', (_evento, ativo) => definirInicializacaoComWindows(ativo));

app.on('ready', async () => {
  try {
    logElectron('Iniciando aplicacao...');
    await iniciarServidor();
    criarBandeja();
    // Abre a janela tambem quando sobe junto com o Windows: a primeira
    // varredura das pastas roda agora e o modal de boas-vindas mostra os
    // boletos novos para revisao. Fechar a janela deixa o app na bandeja.
    criarJanela();
    if (iniciadoComWindows) logElectron('Iniciado junto com o Windows.');

    setInterval(verificarNovasImportacoes, INTERVALO_NOTIFICACOES_MS);
    verificarNovasImportacoes();

    if (app.isPackaged) {
      const buscarAtualizacao = () =>
        autoUpdater.checkForUpdates().catch(erro => {
          logErroElectron('Erro ao verificar atualizacoes:', erro);
        });
      buscarAtualizacao();
      // O app pode ficar dias aberto na bandeja; continua procurando versoes novas.
      setInterval(buscarAtualizacao, INTERVALO_BUSCA_ATUALIZACAO_MS);
    }
  } catch (erro) {
    logErroElectron('Falha ao inicializar aplicacao:', erro);
    dialog.showErrorBox('Erro ao iniciar a aplicacao', `Nao foi possivel iniciar o backend automaticamente.\n\n${erro.message}`);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  // A janela so e destruida ao sair de verdade; enquanto isso, o app segue na bandeja.
  if (saindoDeVerdade) {
    encerrarServidor();
    app.quit();
  }
});

app.on('activate', mostrarJanela);

app.on('before-quit', () => {
  saindoDeVerdade = true;
  encerrarServidor();
});

app.on('will-quit', () => {
  encerrarServidor();
});
