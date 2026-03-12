const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const waitOn = require('wait-on');
const fs = require('fs');

let mainWindow;
let serverProcess;
const logPath = path.join(app.getPath('userData'), 'app-log.txt');

function log(message) {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] ${message}\n`;
  fs.appendFileSync(logPath, logMessage);
  console.log(message);
}

function createWindow() {
  log('Starting application...');
  
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
    title: "ניהול משימות ולקוחות - נקודה הוצאה לאור",
    show: false // Don't show until ready
  });

  const isDev = !app.isPackaged;
  const url = 'http://localhost:3000';
  
  // In production with asar:false, the path is resources/app/dist/server.cjs
  const serverPath = isDev 
    ? path.join(__dirname, 'server.ts')
    : path.join(__dirname, 'dist', 'server.cjs');

  log(`Mode: ${isDev ? 'Development' : 'Production'}`);
  log(`Server Path: ${serverPath}`);
  log(`App Path: ${__dirname}`);

  // Check if server file exists
  if (!fs.existsSync(serverPath)) {
    log(`CRITICAL: Server file not found at ${serverPath}`);
  }

  // Start the server process
  const serverEnv = { 
    ...process.env, 
    NODE_ENV: isDev ? 'development' : 'production',
    DATABASE_PATH: path.join(app.getPath('userData'), 'database.sqlite'),
    PORT: '3000'
  };

  if (isDev) {
    const tsxPath = path.join(__dirname, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
    serverProcess = spawn(`"${tsxPath}"`, [`"${serverPath}"`], { shell: true, env: serverEnv });
  } else {
    // In production, we run the compiled JS file with node
    serverProcess = spawn('node', [`"${serverPath}"`], { 
      shell: true, 
      env: serverEnv 
    });
  }

  serverProcess.stdout.on('data', (data) => log(`Server: ${data}`));
  serverProcess.stderr.on('data', (data) => log(`Server Error: ${data}`));

  // Wait for the server to be ready
  const opts = {
    resources: [url],
    timeout: 30000, // 30 seconds timeout
  };

  log('Waiting for server to start on http://localhost:3000...');

  waitOn(opts, (err) => {
    if (err) {
      log(`Wait-on Error: ${err}`);
      dialog.showErrorBox('שגיאת מערכת', 'השרת הפנימי לא הצליח להתניע תוך 30 שניות. אנא בדוק את קובץ הלוג בכתובת: ' + logPath);
      if (!isDev) app.quit();
      return;
    }

    log('Server is ready! Loading URL...');
    mainWindow.loadURL(url);
    
    mainWindow.once('ready-to-show', () => {
      mainWindow.show();
      if (isDev) mainWindow.webContents.openDevTools();
    });
  });

  mainWindow.on('closed', function () {
    mainWindow = null;
  });

  // If page fails to load
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    log(`Failed to load: ${errorCode} - ${errorDescription}`);
    if (errorCode !== -3) { // Ignore aborted
      mainWindow.webContents.openDevTools();
    }
  });
}

// Automatic local backup scheduler
function startBackupScheduler() {
  const http = require('http');
  
  setInterval(async () => {
    try {
      // 1. Check if local backup is enabled in settings
      http.get('http://localhost:3000/api/settings', (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            const settings = JSON.parse(data);
            if (settings && settings.local_backup_enabled) {
              log('Auto-backup: Local backup is enabled, starting export...');
              
              // 2. Fetch all data
              http.get('http://localhost:3000/api/backup/export-json', (res2) => {
                let backupData = '';
                res2.on('data', (chunk) => backupData += chunk);
                res2.on('end', () => {
                  try {
                    const backupDir = path.join(app.getPath('documents'), 'Nekuda_Backups');
                    if (!fs.existsSync(backupDir)) {
                      fs.mkdirSync(backupDir, { recursive: true });
                    }
                    
                    const backupPath = path.join(backupDir, 'latest_backup.json');
                    fs.writeFileSync(backupPath, backupData);
                    log(`Auto-backup: Successfully saved to ${backupPath}`);
                  } catch (e) {
                    log(`Auto-backup Error (saving): ${e.message}`);
                  }
                });
              }).on('error', (e) => log(`Auto-backup Error (fetching data): ${e.message}`));
            }
          } catch (e) {
            log(`Auto-backup Error (parsing settings): ${e.message}`);
          }
        });
      }).on('error', (e) => log(`Auto-backup Error (fetching settings): ${e.message}`));
    } catch (err) {
      log(`Auto-backup Critical Error: ${err.message}`);
    }
  }, 5 * 60 * 1000); // Every 5 minutes
}

app.on('ready', () => {
  createWindow();
  startBackupScheduler();
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') {
    if (serverProcess) {
      log('Killing server process...');
      serverProcess.kill();
    }
    app.quit();
  }
});
