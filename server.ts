import express from "express";
import Database from "better-sqlite3";
import path from "path";
import nodemailer from "nodemailer";
import { fileURLToPath } from "url";
import { google } from "googleapis";
import cookieSession from "cookie-session";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, "database.sqlite");
const db = new Database(dbPath);

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    sender_name TEXT DEFAULT 'נקודה הוצאה לאור',
    reply_to TEXT DEFAULT '',
    smtp_host TEXT,
    smtp_port INTEGER,
    smtp_user TEXT,
    smtp_pass TEXT,
    google_spreadsheet_id TEXT,
    google_auto_backup INTEGER DEFAULT 0,
    local_backup_enabled INTEGER DEFAULT 0,
    web_auto_download INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    details TEXT,
    color TEXT DEFAULT 'transparent'
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    employee_id INTEGER,
    description TEXT NOT NULL,
    status TEXT DEFAULT 'open',
    reminder_at DATETIME,
    due_date DATETIME,
    reminder_sent INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    FOREIGN KEY (employee_id) REFERENCES employees(id)
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'user'
  );

  INSERT OR IGNORE INTO settings (id) VALUES (1);
  
  -- Add default admin user if no users exist
  INSERT OR IGNORE INTO users (username, password, role) 
  SELECT 'admin', 'admin123', 'admin'
  WHERE NOT EXISTS (SELECT 1 FROM users);
`);

console.log("Database initialized.");
try {
  const counts = {
    customers: db.prepare("SELECT count(*) as count FROM customers").get().count,
    employees: db.prepare("SELECT count(*) as count FROM employees").get().count,
    tasks: db.prepare("SELECT count(*) as count FROM tasks").get().count
  };
  console.log("Current record counts:", counts);
} catch (err) {
  console.error("Error fetching record counts:", err);
}

// Migration: Ensure columns exist in settings table
const settingsColumns = [
  { name: 'google_spreadsheet_id', type: 'TEXT' },
  { name: 'google_auto_backup', type: 'INTEGER DEFAULT 0' },
  { name: 'local_backup_enabled', type: 'INTEGER DEFAULT 0' },
  { name: 'web_auto_download', type: 'INTEGER DEFAULT 0' }
];

for (const col of settingsColumns) {
  try {
    db.exec(`ALTER TABLE settings ADD COLUMN ${col.name} ${col.type};`);
  } catch (err) {}
}

// Migration: Ensure columns exist in tasks table
const columns = [
  { name: 'due_date', type: 'DATETIME' },
  { name: 'reminder_at', type: 'DATETIME' },
  { name: 'reminder_sent', type: 'INTEGER DEFAULT 0' }
];

for (const col of columns) {
  try {
    db.exec(`ALTER TABLE tasks ADD COLUMN ${col.name} ${col.type};`);
    console.log(`Added ${col.name} column to tasks table`);
  } catch (err: any) {
    if (err.message.includes("duplicate column name")) {
      // Column already exists, ignore
    } else {
      console.error(`Migration error (${col.name}):`, err.message);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));
  const isProduction = process.env.NODE_ENV === "production";
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  
  app.use(cookieSession({
    name: 'session',
    keys: [process.env.SESSION_SECRET || 'secret-key'],
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    // Only use secure cookies if we are on a secure origin (like the AI Studio preview)
    // For local localhost development/EXE, we must use secure: false
    secure: !!process.env.APP_URL, 
    sameSite: process.env.APP_URL ? 'none' : 'lax'
  }));

  // Auth Middleware
  const requireAuth = (req: any, res: any, next: any) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    next();
  };

  const requireAdmin = (req: any, res: any, next: any) => {
    if (!req.session.userId || req.session.role !== 'admin') {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  };

  // Auth Routes
  app.post("/api/login", (req: any, res) => {
    const { username, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE username = ? AND password = ?").get(username, password) as any;
    
    if (user) {
      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.role = user.role;
      res.json({ success: true, user: { id: user.id, username: user.username, role: user.role } });
    } else {
      res.status(401).json({ error: "שם משתמש או סיסמה שגויים" });
    }
  });

  app.post("/api/logout", (req: any, res) => {
    req.session = null;
    res.json({ success: true });
  });

  app.get("/api/me", (req: any, res) => {
    if (req.session.userId) {
      res.json({ 
        id: req.session.userId, 
        username: req.session.username, 
        role: req.session.role 
      });
    } else {
      res.status(401).json({ error: "Not logged in" });
    }
  });

  // User Management Routes
  app.get("/api/users", requireAdmin, (req, res) => {
    const users = db.prepare("SELECT id, username, role FROM users").all();
    res.json(users);
  });

  app.post("/api/users", requireAdmin, (req, res) => {
    const { username, password, role } = req.body;
    try {
      db.prepare("INSERT INTO users (username, password, role) VALUES (?, ?, ?)").run(username, password, role || 'user');
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: "Username already exists" });
    }
  });

  app.delete("/api/users/:id", requireAdmin, (req: any, res) => {
    const { id } = req.params;
    if (Number(id) === req.session.userId) {
      return res.status(400).json({ error: "Cannot delete yourself" });
    }
    db.prepare("DELETE FROM users WHERE id = ?").run(id);
    res.json({ success: true });
  });

  app.put("/api/users/:id", requireAdmin, (req, res) => {
    const { id } = req.params;
    const { username, password, role } = req.body;
    if (password) {
      db.prepare("UPDATE users SET username = ?, password = ?, role = ? WHERE id = ?").run(username, password, role, id);
    } else {
      db.prepare("UPDATE users SET username = ?, role = ? WHERE id = ?").run(username, role, id);
    }
    res.json({ success: true });
  });

  const PORT = 3000;

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${appUrl}/api/auth/google/callback`
  );

  console.log("OAuth Redirect URI:", `${appUrl}/api/auth/google/callback`);
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    console.warn("WARNING: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing!");
  }

  // Helper for Google Sheets
  const getSheetsClient = (tokens: any) => {
    const client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET
    );
    client.setCredentials(tokens);
    return google.sheets({ version: 'v4', auth: client });
  };

  // Helper for email
  const sendEmail = async (to: string, subject: string, text: string) => {
    try {
      const settings = db.prepare("SELECT * FROM settings WHERE id = 1").get() as any;
      if (!settings.smtp_user || !settings.smtp_pass) {
        console.log("SMTP not configured. Email would have been sent to:", to);
        console.log("Subject:", subject);
        console.log("Text:", text);
        return;
      }

      const transporter = nodemailer.createTransport({
        host: settings.smtp_host,
        port: settings.smtp_port,
        secure: settings.smtp_port === 465,
        auth: {
          user: settings.smtp_user,
          pass: settings.smtp_pass,
        },
      });

      await transporter.sendMail({
        from: `"${settings.sender_name}" <${settings.smtp_user}>`,
        replyTo: settings.reply_to || settings.smtp_user,
        to,
        subject,
        text,
      });
      console.log(`Email successfully sent to ${to}`);
    } catch (err) {
      console.error(`Failed to send email to ${to}:`, err);
      // We don't throw here to avoid crashing the whole process if one email fails
    }
  };

  // Request Logging Middleware
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`${req.method} ${req.url} - ${res.statusCode} - ${duration}ms`);
    });
    next();
  });

  // Health Check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", time: new Date().toISOString() });
  });

  // Ensure settings table has all columns (Migration)
  try {
    const columns = db.prepare("PRAGMA table_info(settings)").all() as any[];
    const columnNames = columns.map(c => c.name);
    
    if (!columnNames.includes('local_backup_enabled')) {
      db.prepare("ALTER TABLE settings ADD COLUMN local_backup_enabled INTEGER DEFAULT 0").run();
    }
    if (!columnNames.includes('web_auto_download')) {
      db.prepare("ALTER TABLE settings ADD COLUMN web_auto_download INTEGER DEFAULT 0").run();
    }
    console.log("Database migration completed successfully");
  } catch (err) {
    console.error("Migration error:", err);
  }

  // API Routes
  app.get("/api/settings", requireAuth, (req, res) => {
    res.json(db.prepare("SELECT * FROM settings WHERE id = 1").get());
  });

  app.post("/api/settings", requireAuth, (req, res) => {
    try {
      const { sender_name, reply_to, smtp_host, smtp_port, smtp_user, smtp_pass, google_spreadsheet_id, google_auto_backup, local_backup_enabled, web_auto_download } = req.body;
      db.prepare(`
        UPDATE settings SET 
          sender_name = ?, reply_to = ?, smtp_host = ?, smtp_port = ?, smtp_user = ?, smtp_pass = ?,
          google_spreadsheet_id = ?, google_auto_backup = ?, local_backup_enabled = ?, web_auto_download = ?
        WHERE id = 1
      `).run(
        sender_name || 'נקודה הוצאה לאור', 
        reply_to || '', 
        smtp_host || null, 
        smtp_port ? Number(smtp_port) : null, 
        smtp_user || null, 
        smtp_pass || null,
        google_spreadsheet_id || null,
        google_auto_backup ? 1 : 0,
        local_backup_enabled ? 1 : 0,
        web_auto_download ? 1 : 0
      );
      res.json({ success: true });
    } catch (err) {
      console.error("Error updating settings:", err);
      res.status(500).json({ error: "Failed to update settings" });
    }
  });

  // Helper to get the current base URL
  const getBaseUrl = (req: express.Request) => {
    if (process.env.APP_URL) return process.env.APP_URL;
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.headers.host;
    return `${protocol}://${host}`;
  };

  // Google OAuth Routes
  app.get("/api/auth/google/url", requireAuth, (req, res) => {
    const baseUrl = getBaseUrl(req);
    const dynamicClient = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      `${baseUrl}/api/auth/google/callback`
    );

    const url = dynamicClient.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/userinfo.email'],
      prompt: 'consent'
    });
    res.json({ url });
  });

  app.get("/api/auth/google/callback", async (req, res) => {
    const { code } = req.query;
    const baseUrl = getBaseUrl(req);
    try {
      const dynamicClient = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        `${baseUrl}/api/auth/google/callback`
      );
      const { tokens } = await dynamicClient.getToken(code as string);
      (req as any).session.tokens = tokens;
      res.send(`
        <html>
          <body>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
            <p>התחברת בהצלחה לגוגל. החלון ייסגר כעת.</p>
          </body>
        </html>
      `);
    } catch (err) {
      console.error("Google OAuth Error:", err);
      res.status(500).send("Authentication failed");
    }
  });

  app.get("/api/auth/google/status", requireAuth, (req, res) => {
    res.json({ 
      connected: !!(req as any).session?.tokens,
      hasConfig: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
    });
  });

  app.post("/api/auth/google/logout", requireAuth, (req, res) => {
    (req as any).session.tokens = null;
    res.json({ success: true });
  });

  // Backup & Restore Routes
  app.get("/api/backup/export-json", requireAuth, (req, res) => {
    try {
      const data = {
        customers: db.prepare("SELECT * FROM customers").all(),
        employees: db.prepare("SELECT * FROM employees").all(),
        tasks: db.prepare("SELECT * FROM tasks").all(),
        settings: db.prepare("SELECT * FROM settings WHERE id = 1").get()
      };
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: "Failed to export data" });
    }
  });

  app.post("/api/backup/import-json", requireAuth, (req, res) => {
    try {
      const { customers, employees, tasks, settings } = req.body;
      
      db.transaction(() => {
        // Clear existing data
        db.prepare("DELETE FROM tasks").run();
        db.prepare("DELETE FROM customers").run();
        db.prepare("DELETE FROM employees").run();
        
        // Import employees
        const insertEmp = db.prepare("INSERT INTO employees (id, name, email) VALUES (?, ?, ?)");
        for (const emp of employees) insertEmp.run(emp.id, emp.name, emp.email);
        
        // Import customers
        const insertCust = db.prepare("INSERT INTO customers (id, name, details, color) VALUES (?, ?, ?, ?)");
        for (const cust of customers) insertCust.run(cust.id, cust.name, cust.details, cust.color);
        
        // Import tasks
        const insertTask = db.prepare("INSERT INTO tasks (id, customer_id, employee_id, description, status, reminder_at, due_date, reminder_sent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        for (const t of tasks) insertTask.run(t.id, t.customer_id, t.employee_id, t.description, t.status, t.reminder_at, t.due_date, t.reminder_sent, t.created_at);
        
        // Import settings
        if (settings) {
          db.prepare(`
            UPDATE settings SET 
              sender_name = ?, reply_to = ?, smtp_host = ?, smtp_port = ?, smtp_user = ?, smtp_pass = ?,
              google_spreadsheet_id = ?, google_auto_backup = ?, web_auto_download = ?
            WHERE id = 1
          `).run(
            settings.sender_name, settings.reply_to, settings.smtp_host, settings.smtp_port, settings.smtp_user, settings.smtp_pass,
            settings.google_spreadsheet_id, settings.google_auto_backup, settings.web_auto_download || 0
          );
        }
      })();
      
      res.json({ success: true });
    } catch (err) {
      console.error("Import Error:", err);
      res.status(500).json({ error: "Failed to import data" });
    }
  });

  app.post("/api/backup/export-sheets", requireAuth, async (req, res) => {
    const tokens = (req as any).session?.tokens;
    if (!tokens) return res.status(401).json({ error: "Not connected to Google" });

    try {
      const sheets = getSheetsClient(tokens);
      const settings = db.prepare("SELECT * FROM settings WHERE id = 1").get() as any;
      let spreadsheetId = settings.google_spreadsheet_id;

      if (!spreadsheetId) {
        const ss = await sheets.spreadsheets.create({
          requestBody: {
            properties: { title: `גיבוי נקודה הוצאה לאור - ${new Date().toLocaleDateString('he-IL')}` },
            sheets: [
              { properties: { title: 'Customers' } },
              { properties: { title: 'Employees' } },
              { properties: { title: 'Tasks' } }
            ]
          }
        });
        spreadsheetId = ss.data.spreadsheetId;
        db.prepare("UPDATE settings SET google_spreadsheet_id = ? WHERE id = 1").run(spreadsheetId);
      }

      const customers = db.prepare("SELECT * FROM customers").all() as any[];
      const employees = db.prepare("SELECT * FROM employees").all() as any[];
      const tasks = db.prepare("SELECT * FROM tasks").all() as any[];

      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: 'Customers!A1',
        valueInputOption: 'RAW',
        requestBody: {
          values: [['ID', 'Name', 'Details', 'Color'], ...customers.map(c => [c.id, c.name, c.details, c.color])]
        }
      });

      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: 'Employees!A1',
        valueInputOption: 'RAW',
        requestBody: {
          values: [['ID', 'Name', 'Email'], ...employees.map(e => [e.id, e.name, e.email])]
        }
      });

      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: 'Tasks!A1',
        valueInputOption: 'RAW',
        requestBody: {
          values: [['ID', 'Customer ID', 'Employee ID', 'Description', 'Status', 'Reminder At', 'Due Date', 'Created At'], 
                   ...tasks.map(t => [t.id, t.customer_id, t.employee_id, t.description, t.status, t.reminder_at, t.due_date, t.created_at])]
        }
      });

      res.json({ success: true, spreadsheetId });
    } catch (err) {
      console.error("Sheets Export Error:", err);
      res.status(500).json({ error: "Failed to export to Google Sheets" });
    }
  });

  app.post("/api/backup/import-sheets", requireAuth, async (req, res) => {
    const tokens = (req as any).session?.tokens;
    if (!tokens) return res.status(401).json({ error: "Not connected to Google" });

    try {
      const sheets = getSheetsClient(tokens);
      const settings = db.prepare("SELECT * FROM settings WHERE id = 1").get() as any;
      const spreadsheetId = settings.google_spreadsheet_id;

      if (!spreadsheetId) return res.status(400).json({ error: "No spreadsheet ID found" });

      const custRes = await sheets.spreadsheets.values.get({ spreadsheetId, range: 'Customers!A2:D' });
      const empRes = await sheets.spreadsheets.values.get({ spreadsheetId, range: 'Employees!A2:C' });
      const taskRes = await sheets.spreadsheets.values.get({ spreadsheetId, range: 'Tasks!A2:H' });

      db.transaction(() => {
        db.prepare("DELETE FROM tasks").run();
        db.prepare("DELETE FROM customers").run();
        db.prepare("DELETE FROM employees").run();

        if (empRes.data.values) {
          const insert = db.prepare("INSERT INTO employees (id, name, email) VALUES (?, ?, ?)");
          for (const row of empRes.data.values) insert.run(row[0], row[1], row[2]);
        }

        if (custRes.data.values) {
          const insert = db.prepare("INSERT INTO customers (id, name, details, color) VALUES (?, ?, ?, ?)");
          for (const row of custRes.data.values) insert.run(row[0], row[1], row[2], row[3]);
        }

        if (taskRes.data.values) {
          const insert = db.prepare("INSERT INTO tasks (id, customer_id, employee_id, description, status, reminder_at, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
          for (const row of taskRes.data.values) insert.run(row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7]);
        }
      })();

      res.json({ success: true });
    } catch (err) {
      console.error("Sheets Import Error:", err);
      res.status(500).json({ error: "Failed to import from Google Sheets" });
    }
  });

  // Auto-backup helper
  const triggerAutoBackup = async (session: any) => {
    const settings = db.prepare("SELECT * FROM settings WHERE id = 1").get() as any;
    if (settings.google_auto_backup && session?.tokens) {
      console.log("Triggering auto-backup to Google Sheets...");
      // We call the export logic internally or just let the client trigger it
      // For simplicity in this environment, we'll let the client handle it or implement a background sync
    }
  };

  app.get("/api/employees", requireAuth, (req, res) => {
    res.json(db.prepare("SELECT * FROM employees").all());
  });

  app.post("/api/employees", requireAuth, (req, res) => {
    try {
      const { name, email } = req.body;
      const result = db.prepare("INSERT INTO employees (name, email) VALUES (?, ?)").run(name, email);
      res.json({ id: result.lastInsertRowid });
    } catch (err) {
      console.error("Error creating employee:", err);
      res.status(500).json({ error: "Failed to create employee" });
    }
  });

  app.delete("/api/employees/:id", requireAuth, (req, res) => {
    try {
      db.prepare("DELETE FROM employees WHERE id = ?").run(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error("Error deleting employee:", err);
      res.status(500).json({ error: "Failed to delete employee" });
    }
  });

  app.patch("/api/employees/:id", requireAuth, (req, res) => {
    try {
      const { name, email } = req.body;
      db.prepare("UPDATE employees SET name = ?, email = ? WHERE id = ?").run(name, email, req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error("Error updating employee:", err);
      res.status(500).json({ error: "Failed to update employee" });
    }
  });

  app.get("/api/customers", requireAuth, (req, res) => {
    res.json(db.prepare("SELECT * FROM customers").all());
  });

  app.post("/api/customers", requireAuth, (req, res) => {
    try {
      const { name, details, color } = req.body;
      const result = db.prepare("INSERT INTO customers (name, details, color) VALUES (?, ?, ?)").run(name, details, color || 'transparent');
      res.json({ id: result.lastInsertRowid });
    } catch (err) {
      console.error("Error creating customer:", err);
      res.status(500).json({ error: "Failed to create customer" });
    }
  });

  app.post("/api/customers/bulk", requireAuth, (req, res) => {
    try {
      const { customers } = req.body; // Array of {name, details}
      const insert = db.prepare("INSERT INTO customers (name, details) VALUES (?, ?)");
      const insertMany = db.transaction((list) => {
        for (const c of list) insert.run(c.name, c.details);
      });
      insertMany(customers);
      res.json({ success: true });
    } catch (err) {
      console.error("Error bulk creating customers:", err);
      res.status(500).json({ error: "Failed to bulk create customers" });
    }
  });

  app.patch("/api/customers/:id", requireAuth, (req, res) => {
    try {
      const id = parseInt(req.params.id);
      console.log(`PATCH /api/customers/${id} - Body:`, JSON.stringify(req.body));
      const { color, name, details } = req.body;
      
      if (color !== undefined) db.prepare("UPDATE customers SET color = ? WHERE id = ?").run(color, id);
      if (name !== undefined) db.prepare("UPDATE customers SET name = ? WHERE id = ?").run(name, id);
      if (details !== undefined) db.prepare("UPDATE customers SET details = ? WHERE id = ?").run(details, id);
      
      res.json({ success: true });
    } catch (err) {
      console.error("Error updating customer:", err);
      res.status(500).json({ error: "Failed to update customer" });
    }
  });

  app.delete("/api/customers/:id", requireAuth, (req, res) => {
    try {
      db.prepare("DELETE FROM tasks WHERE customer_id = ?").run(req.params.id);
      db.prepare("DELETE FROM customers WHERE id = ?").run(req.params.id);
      res.json({ success: true });
    } catch (err) {
      console.error("Error deleting customer:", err);
      res.status(500).json({ error: "Failed to delete customer" });
    }
  });

  app.get("/api/tasks", requireAuth, (req, res) => {
    res.json(db.prepare(`
      SELECT t.*, c.name as customer_name, e.name as employee_name, e.email as employee_email
      FROM tasks t
      LEFT JOIN customers c ON t.customer_id = c.id
      LEFT JOIN employees e ON t.employee_id = e.id
    `).all());
  });

  app.post("/api/tasks", requireAuth, (req, res) => {
    try {
      console.log("POST /api/tasks - Body:", JSON.stringify(req.body));
      const { customer_id, employee_id, description, reminder_at, due_date } = req.body;
      
      if (!description || description.trim() === "") {
        console.error("Task creation failed: Description is empty");
        return res.status(400).json({ error: "תיאור המשימה הוא חובה" });
      }

      const result = db.prepare("INSERT INTO tasks (customer_id, employee_id, description, reminder_at, due_date) VALUES (?, ?, ?, ?, ?)").run(
        customer_id ? parseInt(customer_id.toString()) : null, 
        employee_id ? parseInt(employee_id.toString()) : null, 
        description.trim(), 
        reminder_at || null, 
        due_date || null
      );
      
      const newTaskId = result.lastInsertRowid;
      console.log("Task created successfully. ID:", newTaskId);

      // Send response immediately to keep UI snappy
      res.json({ id: newTaskId });

      // Handle email in background
      if (employee_id) {
        setTimeout(async () => {
          try {
            const employee = db.prepare("SELECT * FROM employees WHERE id = ?").get(employee_id) as any;
            const customer = customer_id ? db.prepare("SELECT * FROM customers WHERE id = ?").get(customer_id) as any : null;
            
            if (employee && employee.email) {
              let emailText = `שלום ${employee.name},\n\nהוקצתה לך משימה חדשה עבור הלקוח ${customer?.name || 'כללי'}:\n\n"${description}"`;
              if (due_date) {
                emailText += `\n\nתאריך יעד לביצוע: ${new Date(due_date).toLocaleDateString('he-IL')}`;
              }
              emailText += `\n\nבברכה,\nצוות נקודה הוצאה לאור`;

              await sendEmail(
                employee.email,
                `משימה חדשה: ${customer?.name || 'כללי'}`,
                emailText
              );
            }
          } catch (emailErr) {
            console.error("Background email error:", emailErr);
          }
        }, 0);
      }
    } catch (err: any) {
      console.error("Critical error in POST /api/tasks:", err);
      res.status(500).json({ error: `שגיאה פנימית בשרת: ${err.message || 'שגיאה לא ידועה'}` });
    }
  });

  app.patch("/api/tasks/:id", requireAuth, (req, res) => {
    try {
      const id = parseInt(req.params.id);
      console.log(`PATCH /api/tasks/${id} - Body:`, JSON.stringify(req.body));
      const { status, description, employee_id, reminder_at, due_date } = req.body;
      const updates = [];
      const params = [];
      
      if (status) { updates.push("status = ?"); params.push(status); }
      if (description) { updates.push("description = ?"); params.push(description); }
      if (employee_id !== undefined) { updates.push("employee_id = ?"); params.push(employee_id || null); }
      if (reminder_at !== undefined) { updates.push("reminder_at = ?"); params.push(reminder_at || null); }
      if (due_date !== undefined) { updates.push("due_date = ?"); params.push(due_date || null); }
      
      if (updates.length > 0) {
        params.push(id);
        db.prepare(`UPDATE tasks SET ${updates.join(", ")} WHERE id = ?`).run(...params);
      }
      res.json({ success: true });
    } catch (err) {
      console.error("Error updating task:", err);
      res.status(500).json({ error: "Failed to update task" });
    }
  });

  app.delete("/api/tasks/:id", requireAuth, (req, res) => {
    db.prepare("DELETE FROM tasks WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  app.post("/api/tasks/lock-meeting", requireAuth, async (req, res) => {
    try {
      const activeTasks = db.prepare(`
        SELECT t.*, c.name as customer_name, e.name as employee_name, e.email as employee_email
        FROM tasks t
        JOIN customers c ON t.customer_id = c.id
        JOIN employees e ON t.employee_id = e.id
        WHERE t.status = 'open'
      `).all() as any[];

      // We no longer send emails here as per user request.
      // The client will handle generating the PDF report.
      
      res.json({ success: true, count: activeTasks.length, tasks: activeTasks });
    } catch (err) {
      console.error("Error in lock-meeting:", err);
      res.status(500).json({ error: "Failed to process meeting summary" });
    }
  });

  // Reminder Polling
  setInterval(async () => {
    try {
      const now = new Date().toISOString();
      const pendingReminders = db.prepare(`
        SELECT t.*, e.email as employee_email, e.name as employee_name, c.name as customer_name
        FROM tasks t
        JOIN employees e ON t.employee_id = e.id
        JOIN customers c ON t.customer_id = c.id
        WHERE t.reminder_at <= ? AND t.reminder_sent = 0 AND t.status = 'open'
      `).all(now) as any[];

      for (const task of pendingReminders) {
        try {
          await sendEmail(
            task.employee_email,
            `תזכורת למשימה: ${task.customer_name}`,
            `שלום ${task.employee_name},\n\nזוהי תזכורת למשימה עבור הלקוח ${task.customer_name}:\n\n"${task.description}"\n\nבברכה,\nצוות נקודה הוצאה לאור`
          );
          db.prepare("UPDATE tasks SET reminder_sent = 1 WHERE id = ?").run(task.id);
        } catch (emailErr) {
          console.error(`Failed to send reminder email for task ${task.id}:`, emailErr);
        }
      }
    } catch (pollErr) {
      console.error("Error in reminder polling interval:", pollErr);
    }
  }, 60000); // Check every minute

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
