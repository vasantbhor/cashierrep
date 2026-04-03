const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const DB_FILENAME = 'cash_data_db.json';
// Use __dirname to ensure we stay in the project root where main.js is located
const STORAGE_DIR = path.join(__dirname, 'storage');
const DB_PATH = path.join(STORAGE_DIR, DB_FILENAME);

console.log('--- STORAGE DEBUG ---');
console.log('Current __dirname:', __dirname);
console.log('Target Storage Path:', DB_PATH);

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    icon: path.join(__dirname, 'icon.ico'),
  });

  win.loadFile('index.html');
}

// IPC Handlers for Auto-Storage
ipcMain.handle('load-db', async () => {
    try {
        if (fs.existsSync(DB_PATH)) {
            const data = fs.readFileSync(DB_PATH, 'utf8');
            return JSON.parse(data);
        }
        return null; // File doesn't exist yet
    } catch (error) {
        console.error('Failed to load database:', error);
        throw error;
    }
});

ipcMain.handle('save-db', async (event, data) => {
    try {
        // Ensure storage directory exists
        if (!fs.existsSync(STORAGE_DIR)) {
            console.log('Creating storage directory at:', STORAGE_DIR);
            fs.mkdirSync(STORAGE_DIR, { recursive: true });
        }
        fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (error) {
        console.error('Failed to save database:', error);
        throw error;
    }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
