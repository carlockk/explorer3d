const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs').promises;
const os = require('os');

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
