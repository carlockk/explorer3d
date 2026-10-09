const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs').promises;
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false, // Permitir carga de miniaturas locales
    },
    backgroundColor: '#000000',
  });

  win.loadURL('http://localhost:3000');
}

// IPC Handlers
ipcMain.handle('get-home-path', () => os.homedir());

ipcMain.handle('get-navigation-roots', async () => {
  const home = os.homedir();
  const folders = [
    ['Inicio', home],
    ['Escritorio', path.join(home, 'Desktop')],
    ['Descargas', path.join(home, 'Downloads')],
    ['Documentos', path.join(home, 'Documents')],
    ['Imágenes', path.join(home, 'Pictures')],
    ['Música', path.join(home, 'Music')],
    ['Vídeos', path.join(home, 'Videos')]
  ];
  const quickAccess = (await Promise.all(folders.map(async ([name, folderPath]) => {
    try {
      return (await fs.stat(folderPath)).isDirectory() ? { name, path: folderPath } : null;
    } catch {
      return null;
    }
  }))).filter(Boolean);

  let drives = [];
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        'Get-PSDrive -PSProvider FileSystem | Select-Object -ExpandProperty Root'
      ]);
      drives = stdout.split(/\r?\n/).map(root => root.trim())
        .filter(root => /^[a-z]:\\$/i.test(root) || root.startsWith('\\\\'))
        .map(root => ({ name: root, path: root }));
    } catch (error) {
      console.error('Error listing drives:', error);
      drives = [{ name: path.parse(home).root, path: path.parse(home).root }];
    }
  } else {
    drives = [{ name: '/', path: '/' }];
  }

  return { quickAccess, drives };
});

ipcMain.handle('read-dir', async (event, dirPath) => {
  try {
    const files = await fs.readdir(dirPath, { withFileTypes: true });
    return files.map(file => ({
      name: file.name,
      isDirectory: file.isDirectory(),
      path: path.join(dirPath, file.name)
    }));
  } catch (error) {
    console.error('Error reading directory:', error);
    return [];
  }
});

ipcMain.handle('open-file', async (event, filePath) => {
  return await shell.openPath(filePath);
});

// NUEVO: Extraer icono real del sistema operativo
ipcMain.handle('get-file-icon', async (event, filePath) => {
  try {
    const icon = await app.getFileIcon(filePath, { size: 'large' });
    return icon.toDataURL(); // Retorna el icono como imagen base64
  } catch (error) {
    return null;
  }
});

// NUEVO: Manejo de rutas robusto para Windows
ipcMain.handle('get-parent-path', (event, currentPath) => {
  const parent = path.dirname(currentPath);
  return parent === currentPath ? null : parent;
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
