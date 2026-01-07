const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
    const win = new BrowserWindow({
        width: 1280,
        height: 720,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            webSecurity: false // Allow loading local resources if needed
        },
        autoHideMenuBar: true,
        backgroundColor: '#000000',
        icon: path.join(__dirname, 'icon.png') // If you have an icon later
    });

    win.maximize();

    // Check if we are in dev mode (env var or argv)
    const isDev = !app.isPackaged;

    if (isDev) {
        // In dev, load the Vite dev server
        win.loadURL('http://localhost:3000');
        // Open DevTools
        // win.webContents.openDevTools();
    } else {
        // In production, load the built index.html
        win.loadFile(path.join(__dirname, 'dist', 'index.html'));
    }
}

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
