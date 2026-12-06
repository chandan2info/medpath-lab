const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { pathToFileURL } = require('node:url');

const BACKEND_PORT = Number(process.env.MEDPATH_BACKEND_PORT || 8081);
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const BACKEND_START_TIMEOUT_MS = 45_000;
const BACKEND_STOP_TIMEOUT_MS = 15_000;
let backendProcess;
let mainWindow;
let maintenanceInProgress = false;

function dataDirectory() {
  return process.env.MEDPATH_DATA_DIR || path.join(app.getPath('documents'), 'MedPath_Data');
}

function backendExecutable() {
  if (process.env.MEDPATH_BACKEND_COMMAND) return process.env.MEDPATH_BACKEND_COMMAND;
  return path.join(process.resourcesPath, 'backend',
    process.platform === 'win32' ? 'medpath-backend.exe' : 'medpath-backend');
}

function maintenanceExecutable() {
  if (process.env.MEDPATH_MAINTENANCE_COMMAND) return process.env.MEDPATH_MAINTENANCE_COMMAND;
  return path.join(process.resourcesPath, 'maintenance',
    process.platform === 'win32' ? 'medpath-maintenance.exe' : 'medpath-maintenance');
}

function waitForBackend() {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const request = http.get(`${BACKEND_URL}/actuator/health`, response => {
        response.resume();
        if (response.statusCode && response.statusCode < 500) return resolve();
        retry();
      });
      request.setTimeout(1500, () => request.destroy());
      request.on('error', retry);
    };
    const retry = () => {
      if (Date.now() - startedAt > BACKEND_START_TIMEOUT_MS) {
        return reject(new Error('MedPath backend did not become ready. Your local data has not been changed.'));
      }
      setTimeout(check, 500);
    };
    check();
  });
}

async function startBackend() {
  if (backendProcess) return;
  const executable = backendExecutable();
  if (!fs.existsSync(executable)) {
    throw new Error('The packaged MedPath backend runtime is missing. Reinstall the application or contact support.');
  }
  backendProcess = spawn(executable, [], {
    cwd: path.dirname(executable), windowsHide: true, stdio: 'ignore',
    env: { ...process.env, MEDPATH_DATA_DIR: dataDirectory(), SERVER_PORT: String(BACKEND_PORT) }
  });
  backendProcess.once('exit', () => { backendProcess = undefined; });
  await waitForBackend();
}

function stopBackend() {
  if (!backendProcess) return Promise.resolve();
  const child = backendProcess;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('The backend did not stop safely. Restore was not started.'));
    }, BACKEND_STOP_TIMEOUT_MS);
    child.once('exit', code => {
      clearTimeout(timeout);
      backendProcess = undefined;
      if (code === null || code === 0 || code === 143) resolve();
      else reject(new Error(`Backend exited unexpectedly (code ${code}). Restore was not started.`));
    });
    child.kill('SIGTERM');
  });
}

function registerDesktopHandlers() {
  ipcMain.handle('medpath:runtime-info', () => ({
    platform: process.platform, dataDirectory: dataDirectory(),
    backendUrl: BACKEND_URL, desktopVersion: app.getVersion()
  }));

  ipcMain.handle('medpath:restore-staged-backup', async (_event, stagedFileName) => {
    if (maintenanceInProgress) throw new Error('A maintenance operation is already running.');
    if (typeof stagedFileName !== 'string' || !/^restore-[0-9a-f-]{36}\.zip$/.test(stagedFileName)) {
      throw new Error('The selected restore plan is invalid. Validate the backup again.');
    }
    const stagedArchive = path.join(dataDirectory(), 'Backups', 'Restore-Staging', stagedFileName);
    const maintenance = maintenanceExecutable();
    if (!fs.existsSync(stagedArchive) || !fs.existsSync(maintenance)) {
      throw new Error('The staged backup or maintenance runtime is missing. No data was changed.');
    }
    const confirmation = await dialog.showMessageBox(mainWindow, {
      type: 'warning', buttons: ['Cancel', 'Restore backup'], defaultId: 0, cancelId: 0,
      title: 'Restore MedPath data?',
      message: 'MedPath will close temporarily and replace its active local data.',
      detail: 'A pre-restore recovery copy will be retained. Do not turn off this computer during the restore.'
    });
    if (confirmation.response !== 1) return { status: 'CANCELLED' };

    maintenanceInProgress = true;
    try {
      await stopBackend();
      await new Promise((resolve, reject) => {
        const child = spawn(maintenance, [stagedArchive, dataDirectory()],
          { cwd: path.dirname(maintenance), windowsHide: true, stdio: 'ignore' });
        child.once('error', reject);
        child.once('exit', code => code === 0 ? resolve() :
          reject(new Error(`Restore failed (exit code ${code}). Inspect the retained recovery folder before retrying.`)));
      });
      await startBackend();
      return { status: 'RESTORED_AND_VERIFIED' };
    } catch (error) {
      try { await startBackend(); } catch (_) { /* Keep the maintenance error. */ }
      throw error;
    } finally {
      maintenanceInProgress = false;
    }
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440, height: 960, minWidth: 1080, minHeight: 720,
    show: false, backgroundColor: '#f4f8f8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  const rendererUrl = process.env.MEDPATH_RENDERER_URL;
  if (rendererUrl) await mainWindow.loadURL(rendererUrl);
  else await mainWindow.loadFile(path.join(process.resourcesPath, 'renderer', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = undefined; });
}

app.whenReady().then(async () => {
  registerDesktopHandlers();
  await startBackend();
  await createWindow();
}).catch(async error => {
  await dialog.showMessageBox({ type: 'error', title: 'MedPath could not start', message: error.message });
  app.quit();
});

app.on('before-quit', event => {
  if (backendProcess) {
    event.preventDefault();
    stopBackend().finally(() => app.quit());
  }
});
