import React, { useState, useEffect, useMemo } from 'react';
import { 
  Users, 
  UserPlus, 
  Plus, 
  Mail, 
  Download, 
  Settings as SettingsIcon, 
  Trash2, 
  CheckCircle2, 
  Circle, 
  Bell, 
  FileText, 
  Save,
  Lock,
  FileSpreadsheet,
  Printer,
  Edit2,
  X,
  Copy,
  RefreshCw,
  CloudUpload,
  Upload,
  FileJson,
  LogOut,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Employee, Customer, Task, Settings, User } from './types';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<'customers' | 'employees' | 'tasks' | 'settings'>('customers');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<number[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', role: 'user' as 'user' | 'admin' });

  // Modals
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [showAddEmployee, setShowAddEmployee] = useState(false);
  const [newEmployee, setNewEmployee] = useState({ name: '', email: '' });
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(true);

  // Custom Dialogs
  const [alertConfig, setAlertConfig] = useState<{ show: boolean, title: string, message: string } | null>(null);
  const [confirmConfig, setConfirmConfig] = useState<{ show: boolean, title: string, message: string, onConfirm: () => void } | null>(null);

  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      console.error('Global error:', event.error);
      // We don't want to show the error screen for every minor error, 
      // but we log it for debugging.
    };
    window.addEventListener('error', handleError);
    checkAuth();

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        checkGoogleStatus();
        showAlert('הצלחה', 'התחברת בהצלחה לגוגל!');
      }
    };
    window.addEventListener('message', handleMessage);

    // Web Auto-download interval
    const backupInterval = setInterval(() => {
      // We check the settings state. Since settings might change, we use a ref or just check the latest state
      // But in a simple way, we can use the settings state directly if we handle the closure correctly
    }, 5 * 60 * 1000);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('message', handleMessage);
      clearInterval(backupInterval);
    };
  }, []);

  useEffect(() => {
    let interval: any;
    if (settings?.web_auto_download) {
      console.log('Web auto-download enabled');
      interval = setInterval(() => {
        console.log('Executing web auto-download...');
        exportToJson();
      }, 5 * 60 * 1000);
    }
    return () => clearInterval(interval);
  }, [settings?.web_auto_download]);

  const checkGoogleStatus = async () => {
    try {
      const res = await fetch('/api/auth/google/status');
      const data = await res.json();
      setGoogleConnected(data.connected);
      setGoogleConfigured(data.hasConfig);
    } catch (err) {
      console.error('Error checking google status:', err);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      const res = await fetch('/api/auth/google/url');
      const { url } = await res.json();
      window.open(url, 'google_oauth', 'width=600,height=700');
    } catch (err) {
      showAlert('שגיאה', 'נכשל בקבלת כתובת התחברות');
    }
  };

  const handleGoogleLogout = async () => {
    try {
      await fetch('/api/auth/google/logout', { method: 'POST' });
      setGoogleConnected(false);
      showAlert('הצלחה', 'התנתקת מגוגל');
    } catch (err) {
      showAlert('שגיאה', 'נכשל בהתנתקות');
    }
  };

  const exportToJson = async () => {
    try {
      const res = await fetch('/api/backup/export-json');
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showAlert('שגיאה', 'נכשל בייצוא נתונים');
    }
  };

  const importFromJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        showConfirm('ייבוא נתונים', 'ייבוא נתונים ימחק את כל הנתונים הקיימים ויחליף אותם בנתונים מהקובץ. האם אתה בטוח?', async () => {
          const res = await fetch('/api/backup/import-json', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
          });
          if (res.ok) {
            showAlert('הצלחה', 'הנתונים יובאו בהצלחה');
            fetchData();
          } else {
            throw new Error('Import failed');
          }
        });
      } catch (err) {
        showAlert('שגיאה', 'נכשל בייבוא נתונים. וודא שהקובץ תקין.');
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset input
  };

  const exportToSheets = async () => {
    if (!googleConnected) return showAlert('שגיאה', 'אנא התחבר לגוגל תחילה');
    try {
      setLoading(true);
      const res = await fetch('/api/backup/export-sheets', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showAlert('הצלחה', 'הנתונים גובו בהצלחה לגוגל שיטס!');
        fetchData(); // Refresh settings to get spreadsheet ID
      } else {
        throw new Error(data.error);
      }
    } catch (err: any) {
      showAlert('שגיאה', `נכשל בגיבוי לגוגל שיטס: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const importFromSheets = async () => {
    if (!googleConnected) return showAlert('שגיאה', 'אנא התחבר לגוגל תחילה');
    showConfirm('ייבוא מגוגל שיטס', 'ייבוא מגוגל שיטס ימחק את כל הנתונים הקיימים ויחליף אותם בנתונים מהגיליון. האם אתה בטוח?', async () => {
      try {
        setLoading(true);
        const res = await fetch('/api/backup/import-sheets', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          showAlert('הצלחה', 'הנתונים יובאו בהצלחה מגוגל שיטס!');
          fetchData();
        } else {
          throw new Error(data.error);
        }
      } catch (err: any) {
        showAlert('שגיאה', `נכשל בייבוא מגוגל שיטס: ${err.message}`);
      } finally {
        setLoading(false);
      }
    });
  };

  const triggerAutoBackupIfEnabled = () => {
    if (settings?.google_auto_backup && googleConnected) {
      console.log('Auto-backup triggered');
      fetch('/api/backup/export-sheets', { method: 'POST' }).catch(err => console.error('Auto-backup failed:', err));
    }
  };

  const showAlert = (title: string, message: string) => setAlertConfig({ show: true, title, message });
  const showConfirm = (title: string, message: string, onConfirm: () => void) => setConfirmConfig({ show: true, title, message, onConfirm });

  const checkAuth = async () => {
    try {
      const response = await fetch('/api/me');
      if (response.ok) {
        const userData = await response.json();
        setUser(userData);
        fetchData(true);
        checkGoogleStatus();
      } else {
        setUser(null);
      }
    } catch (err) {
      setUser(null);
    } finally {
      setAuthChecked(true);
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const username = formData.get('username') as string;
    const password = formData.get('password') as string;

    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      if (response.ok) {
        const data = await response.json();
        setUser(data.user);
        fetchData(true);
        checkGoogleStatus();
      } else {
        const error = await response.json();
        showAlert('שגיאה', error.error || 'התחברות נכשלה');
      }
    } catch (err) {
      showAlert('שגיאה', 'שגיאת תקשורת');
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/logout', { method: 'POST' });
      setUser(null);
      setActiveTab('customers');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const fetchData = async (isInitial = false) => {
    if (isInitial) {
      setLoading(true);
      setError(null);
    }
    try {
      const fetchWithTimeout = async (url: string, options: RequestInit = {}, timeout = 10000) => {
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), timeout);
        try {
          const response = await fetch(url, { ...options, signal: controller.signal });
          clearTimeout(id);
          if (!response.ok) throw new Error(`HTTP error! status: ${response.status} for ${url}`);
          return response.json();
        } catch (e) {
          clearTimeout(id);
          throw e;
        }
      };

      console.log('Fetching data...');
      const [custData, empData, taskData, settData] = await Promise.all([
        fetchWithTimeout('/api/customers'),
        fetchWithTimeout('/api/employees'),
        fetchWithTimeout('/api/tasks'),
        fetchWithTimeout('/api/settings')
      ]);

      setCustomers(custData);
      setEmployees(empData);
      setTasks(taskData);
      setSettings(settData);
      console.log('Data fetched successfully');

      if (user?.role === 'admin') {
        fetchUsers();
      }
    } catch (err) {
      console.error('Fetch error:', err);
      if (isInitial) {
        setError('אירעה שגיאה בטעינת הנתונים. אנא וודא שהשרת פועל ונסה שוב.');
      }
    } finally {
      if (isInitial) setLoading(false);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch('/api/users');
      if (res.ok) setUsers(await res.json());
    } catch (err) {
      console.error('Fetch users error:', err);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser)
      });
      if (res.ok) {
        fetchUsers();
        setShowAddUser(false);
        setNewUser({ username: '', password: '', role: 'user' });
        showAlert('הצלחה', 'משתמש נוסף בהצלחה');
      } else {
        const data = await res.json();
        showAlert('שגיאה', data.error || 'נכשל בהוספת משתמש');
      }
    } catch (err) {
      showAlert('שגיאה', 'שגיאת תקשורת');
    }
  };

  const handleDeleteUser = async (userId: number) => {
    try {
      const res = await fetch(`/api/users/${userId}`, { method: 'DELETE' });
      if (res.ok) {
        fetchUsers();
        showAlert('הצלחה', 'משתמש נמחק בהצלחה');
      } else {
        const data = await res.json();
        showAlert('שגיאה', data.error || 'נכשל במחיקת משתמש');
      }
    } catch (err) {
      showAlert('שגיאה', 'שגיאת תקשורת');
    }
  };

  const addCustomer = async (name: string, details: string) => {
    console.log('Adding customer:', name);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, details })
      });
      if (!res.ok) throw new Error(`Failed to add customer: ${res.status}`);
      await fetchData();
      triggerAutoBackupIfEnabled();
    } catch (err) {
      console.error('Add customer error:', err);
      showAlert('שגיאה', 'נכשל בהוספת לקוח. אנא נסה שוב.');
    }
  };

  const handleBulkImport = async () => {
    console.log('Bulk importing customers');
    try {
      const lines = bulkText.split('\n').filter(l => l.trim());
      const newCustomers = lines.map(line => {
        const parts = line.split('\t');
        return {
          name: parts[0]?.trim() || 'ללא שם',
          details: parts[1]?.trim() || ''
        };
      });
      const res = await fetch('/api/customers/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customers: newCustomers })
      });
      if (!res.ok) throw new Error(`Failed to import customers: ${res.status}`);
      setBulkText('');
      setShowBulkImport(false);
      await fetchData();
      triggerAutoBackupIfEnabled();
    } catch (err) {
      console.error('Bulk import error:', err);
      showAlert('שגיאה', 'נכשל בייבוא רשימה. אנא וודא שהפורמט תקין.');
    }
  };

  const addTask = async (customerId: number, description: string, employeeId?: number, reminderAt?: string, dueDate?: string) => {
    const trimmedDesc = description.trim();
    console.log('Adding task for customer:', customerId, 'Description:', trimmedDesc, 'Employee:', employeeId, 'Reminder:', reminderAt, 'Due:', dueDate);
    
    if (!trimmedDesc) {
      showAlert('שגיאה', 'תיאור המשימה אינו יכול להיות ריק.');
      return;
    }

    try {
      const payload = { 
        customer_id: customerId, 
        description: trimmedDesc, 
        employee_id: employeeId || null, 
        reminder_at: reminderAt || null,
        due_date: dueDate || null
      };
      console.log('Task payload:', payload);
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(`Failed to add task: ${res.status} - ${errorData.error || 'Unknown error'}`);
      }
      console.log('Task added successfully');
      await fetchData();
      triggerAutoBackupIfEnabled();
    } catch (err) {
      console.error('Add task error:', err);
      showAlert('שגיאה', `נכשל בהוספת משימה: ${err instanceof Error ? err.message : 'שגיאה לא ידועה'}`);
    }
  };

  const toggleTaskStatus = async (taskId: number, currentStatus: string) => {
    console.log('Toggling task status:', taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: currentStatus === 'open' ? 'closed' : 'open' })
      });
      if (!res.ok) throw new Error(`Failed to toggle task status: ${res.status}`);
      await fetchData();
      triggerAutoBackupIfEnabled();
    } catch (err) {
      console.error('Toggle task error:', err);
      showAlert('שגיאה', 'נכשל בעדכון סטטוס משימה.');
    }
  };

  const updateCustomerColor = async (customerId: number, color: string) => {
    console.log('Updating customer color:', customerId, color);
    try {
      const res = await fetch(`/api/customers/${customerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ color })
      });
      if (!res.ok) throw new Error(`Failed to update color: ${res.status}`);
      await fetchData();
      triggerAutoBackupIfEnabled();
    } catch (err) {
      console.error('Update color error:', err);
      showAlert('שגיאה', 'נכשל בעדכון צבע הלקוח.');
    }
  };

  const deleteTask = async (taskId: number) => {
    console.log('Deleting task:', taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Failed to delete task: ${res.status}`);
      await fetchData();
      triggerAutoBackupIfEnabled();
    } catch (err) {
      console.error('Delete task error:', err);
      showAlert('שגיאה', 'נכשל במחיקת משימה. אנא נסה שוב.');
    }
  };

  const handleBulkDeleteCustomers = async () => {
    if (selectedCustomerIds.length === 0) return;
    showConfirm(
      'מחיקה קבוצתית',
      `האם אתה בטוח שברצונך למחוק ${selectedCustomerIds.length} לקוחות? כל המשימות שלהם יימחקו גם כן.`,
      async () => {
        try {
          await Promise.all(selectedCustomerIds.map(id => 
            fetch(`/api/customers/${id}`, { method: 'DELETE' })
          ));
          setSelectedCustomerIds([]);
          fetchData();
          triggerAutoBackupIfEnabled();
          showAlert('הצלחה', 'הלקוחות נמחקו בהצלחה');
        } catch (err) {
          showAlert('שגיאה', 'חלק מהמחיקות נכשלו');
          fetchData();
        }
      }
    );
  };

  const generateMeetingReport = (tasksToReport: Task[]) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    // Group tasks by employee
    const tasksByEmployee: { [key: string]: Task[] } = {};
    tasksToReport.forEach(t => {
      const empName = t.employee_name || 'לא הוקצה';
      if (!tasksByEmployee[empName]) tasksByEmployee[empName] = [];
      tasksByEmployee[empName].push(t);
    });

    const html = `
      <html dir="rtl">
        <head>
          <title>סיכום אסיפה - ${format(new Date(), 'dd/MM/yyyy')}</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #334155; }
            .header { border-bottom: 2px solid #1e40af; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center; }
            h1 { color: #1e40af; margin: 0; font-size: 28px; }
            .date { color: #64748b; font-size: 16px; }
            .employee-section { margin-bottom: 40px; page-break-inside: avoid; }
            .employee-name { background-color: #f1f5f9; padding: 10px 15px; border-right: 4px solid #1e40af; font-weight: bold; font-size: 20px; margin-bottom: 15px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #e2e8f0; padding: 12px; text-align: right; }
            th { background-color: #f8fafc; font-weight: bold; color: #475569; }
            .customer-col { width: 20%; }
            .task-col { width: 50%; }
            .due-col { width: 15%; }
            .created-col { width: 15%; }
            @media print {
              button { display: none; }
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>סיכום אסיפת צוות - נקודה הוצאה לאור</h1>
            <div class="date">תאריך: ${format(new Date(), 'dd/MM/yyyy HH:mm')}</div>
          </div>
          
          ${Object.entries(tasksByEmployee).map(([employee, empTasks]) => `
            <div class="employee-section">
              <div class="employee-name">${employee}</div>
              <table>
                <thead>
                  <tr>
                    <th class="customer-col">לקוח</th>
                    <th class="task-col">משימה</th>
                    <th class="due-col">תאריך יעד</th>
                    <th class="created-col">נוצר ב-</th>
                  </tr>
                </thead>
                <tbody>
                  ${empTasks.map(t => `
                    <tr>
                      <td>${t.customer_name}</td>
                      <td>${t.description}</td>
                      <td>${t.due_date ? format(new Date(t.due_date), 'dd/MM/yyyy') : '-'}</td>
                      <td>${format(new Date(t.created_at), 'dd/MM/yyyy')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `).join('')}
          
          <script>
            window.onload = () => {
              window.print();
              // window.close(); // Optional: close after print
            };
          </script>
        </body>
      </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
  };

  const lockMeeting = async () => {
    console.log('Locking meeting and generating report');
    showConfirm(
      'סיום אסיפה',
      'האם אתה בטוח שברצונך לסיים את האסיפה ולהוריד דוח משימות מפורט?',
      async () => {
        try {
          const res = await fetch('/api/tasks/lock-meeting', { method: 'POST' });
          if (!res.ok) throw new Error(`Failed to lock meeting: ${res.status}`);
          const data = await res.json();
          
          if (data.tasks && data.tasks.length > 0) {
            generateMeetingReport(data.tasks);
          } else {
            showAlert('סיום אסיפה', 'לא נמצאו משימות פתוחות לדיווח.');
          }
          
          await fetchData();
        } catch (err) {
          console.error('Lock meeting error:', err);
          showAlert('שגיאה', 'נכשל בהפקת דוח האסיפה.');
        }
      }
    );
  };

  const exportToExcel = () => {
    const data = tasks.map(t => ({
      'לקוח': t.customer_name,
      'משימה': t.description,
      'סטטוס': t.status === 'open' ? 'פתוח' : 'סגור',
      'עובד אחראי': t.employee_name || 'לא הוקצה',
      'תאריך יצירה': format(new Date(t.created_at), 'dd/MM/yyyy HH:mm'),
      'תזכורת': t.reminder_at ? format(new Date(t.reminder_at), 'dd/MM/yyyy HH:mm') : '-',
      'תאריך יעד': t.due_date ? format(new Date(t.due_date), 'dd/MM/yyyy') : '-'
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "משימות");
    XLSX.writeFile(wb, `סיכום_אסיפה_${format(new Date(), 'dd-MM-yyyy')}.xlsx`);
  };

  const printCustomerReport = (customer: Customer) => {
    const customerTasks = tasks.filter(t => t.customer_id === customer.id);
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const html = `
      <html dir="rtl">
        <head>
          <title>דוח לקוח - ${customer.name}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; }
            h1 { color: #1e40af; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th, td { border: 1px solid #ddd; padding: 12px; text-align: right; }
            th { background-color: #f3f4f6; }
            .status-open { color: #b91c1c; }
            .status-closed { color: #047857; }
          </style>
        </head>
        <body>
          <h1>דוח משימות - ${customer.name}</h1>
          <p><strong>פרטים:</strong> ${customer.details || '-'}</p>
          <table>
            <thead>
              <tr>
                <th>משימה</th>
                <th>סטטוס</th>
                <th>אחראי</th>
                <th>תאריך יעד</th>
                <th>תאריך יצירה</th>
              </tr>
            </thead>
            <tbody>
              ${customerTasks.map(t => `
                <tr>
                  <td>${t.description}</td>
                  <td class="status-${t.status}">${t.status === 'open' ? 'פתוח' : 'סגור'}</td>
                  <td>${t.employee_name || '-'}</td>
                  <td>${t.due_date ? format(new Date(t.due_date), 'dd/MM/yyyy') : '-'}</td>
                  <td>${format(new Date(t.created_at), 'dd/MM/yyyy')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          <script>window.print();</script>
        </body>
      </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
  };

  if (loading && !authChecked) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#f5f2ed] text-[#1e40af] space-y-4">
        <div className="w-12 h-12 border-4 border-[#1e40af] border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xl font-bold">טוען נתונים...</p>
      </div>
    );
  }

  if (!user && authChecked) {
    return (
      <div className="min-h-screen bg-[#f5f2ed] flex items-center justify-center p-4" dir="rtl">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white p-8 rounded-3xl shadow-2xl w-full max-w-md border border-slate-200"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-[#1e40af] rounded-2xl flex items-center justify-center text-white font-bold text-3xl mb-4 shadow-lg">נ</div>
            <h1 className="text-2xl font-bold text-[#1e40af]">נקודה הוצאה לאור</h1>
            <p className="text-slate-500">התחברות למערכת ניהול משימות</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-700 block">שם משתמש</label>
              <div className="relative">
                <Users className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input 
                  name="username"
                  type="text" 
                  required
                  className="w-full pr-10 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#1e40af] focus:border-transparent outline-none transition-all"
                  placeholder="הזן שם משתמש"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-700 block">סיסמה</label>
              <div className="relative">
                <Lock className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input 
                  name="password"
                  type="password" 
                  required
                  className="w-full pr-10 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#1e40af] focus:border-transparent outline-none transition-all"
                  placeholder="הזן סיסמה"
                />
              </div>
            </div>

            <button 
              type="submit"
              className="w-full bg-[#1e40af] hover:bg-[#1e3a8a] text-white py-4 rounded-xl font-bold shadow-lg transition-all transform active:scale-95"
            >
              התחבר למערכת
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#f5f2ed] text-slate-800 p-4 text-center space-y-6">
        <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center">
          <X size={32} />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold">בעיה בטעינת האפליקציה</h2>
          <p className="text-slate-600 max-w-md">{error}</p>
        </div>
        <button 
          onClick={() => fetchData(true)}
          className="px-6 py-3 bg-[#1e40af] text-white rounded-xl font-bold shadow-lg hover:bg-[#1e3a8a] transition-all flex items-center gap-2"
        >
          <RefreshCw size={20} />
          <span>נסה שוב</span>
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f2ed] font-sans text-slate-900" dir="rtl">
      {/* Background Branding */}
      <div className="fixed inset-0 pointer-events-none opacity-5 flex items-center justify-center overflow-hidden">
        <h1 className="text-[20vw] font-bold text-[#1e40af] whitespace-nowrap rotate-12">נקודה הוצאה לאור</h1>
      </div>

      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#1e40af] rounded-lg flex items-center justify-center text-white font-bold text-xl">נ</div>
            <div>
              <h1 className="text-xl font-bold text-[#1e40af]">נקודה הוצאה לאור</h1>
              <p className="text-xs text-slate-500">ניהול אסיפות צוות ומשימות</p>
            </div>
          </div>
          
          <nav className="hidden md:flex items-center gap-1">
            <TabButton active={activeTab === 'customers'} onClick={() => setActiveTab('customers')} icon={<Users size={18} />} label="לקוחות" />
            <TabButton active={activeTab === 'tasks'} onClick={() => setActiveTab('tasks')} icon={<FileText size={18} />} label="כל המשימות" />
            <TabButton active={activeTab === 'employees'} onClick={() => setActiveTab('employees')} icon={<UserPlus size={18} />} label="צוות" />
            <TabButton active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} icon={<SettingsIcon size={18} />} label="הגדרות" />
          </nav>

          <div className="flex items-center gap-2">
            <div className="flex flex-col items-end ml-2">
              <span className="text-xs font-bold text-slate-700">{user?.username}</span>
              <button 
                onClick={handleLogout}
                className="text-[10px] text-red-500 hover:underline flex items-center gap-1"
              >
                <LogOut size={10} />
                התנתק
              </button>
            </div>
            <button 
              onClick={() => fetchData(true)}
              className="p-2 text-slate-500 hover:text-[#1e40af] transition-colors"
              title="רענן נתונים"
            >
              <RefreshCw size={20} className={loading ? "animate-spin" : ""} />
            </button>
            <button 
              onClick={lockMeeting}
              className="flex items-center gap-2 bg-gradient-to-r from-[#7c4a32] to-[#9a5d3f] hover:from-[#5d3725] hover:to-[#7c4a32] text-white px-6 py-2.5 rounded-full transition-all font-bold shadow-lg transform hover:scale-105 active:scale-95"
            >
              <CheckCircle2 size={20} />
              <span>סיום אסיפה</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 md:p-6 relative z-10">
        <AnimatePresence mode="wait">
          {activeTab === 'customers' && (
            <motion.div 
              key="customers"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <h2 className="text-2xl font-bold text-slate-800">ניהול לקוחות ומשימות</h2>
                  {selectedCustomerIds.length > 0 && (
                    <motion.button
                      initial={{ scale: 0.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      onClick={handleBulkDeleteCustomers}
                      className="flex items-center gap-2 bg-red-100 text-red-600 px-3 py-1.5 rounded-lg hover:bg-red-200 transition-all font-bold text-sm"
                    >
                      <Trash2 size={16} />
                      <span>מחק {selectedCustomerIds.length} נבחרים</span>
                    </motion.button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => {
                      if (selectedCustomerIds.length === customers.length) {
                        setSelectedCustomerIds([]);
                      } else {
                        setSelectedCustomerIds(customers.map(c => c.id));
                      }
                    }}
                    className="text-sm font-bold text-slate-500 hover:text-[#1e40af] px-2"
                  >
                    {selectedCustomerIds.length === customers.length ? 'בטל בחירה' : 'בחר הכל'}
                  </button>
                  <button 
                    onClick={() => setShowBulkImport(true)}
                    className="flex items-center gap-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 px-4 py-2 rounded-lg transition-all"
                  >
                    <Copy size={18} />
                    <span>הדבקת רשימה</span>
                  </button>
                  <button 
                    onClick={() => setEditingCustomer({ id: 0, name: '', details: '', color: 'transparent' })}
                    className="flex items-center gap-2 bg-[#1e40af] hover:bg-[#1e3a8a] text-white px-4 py-2 rounded-lg transition-all shadow-md"
                  >
                    <Plus size={18} />
                    <span>לקוח חדש</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {customers.map(customer => (
                  <CustomerCard 
                    key={customer.id} 
                    customer={customer} 
                    isSelected={selectedCustomerIds.includes(customer.id)}
                    onSelect={(selected) => {
                      if (selected) {
                        setSelectedCustomerIds([...selectedCustomerIds, customer.id]);
                      } else {
                        setSelectedCustomerIds(selectedCustomerIds.filter(id => id !== customer.id));
                      }
                    }}
                    tasks={tasks.filter(t => t.customer_id === customer.id)}
                    employees={employees}
                    onAddTask={addTask}
                    onToggleTask={toggleTaskStatus}
                    onEditTask={(task) => setEditingTask(task)}
                    onDeleteTask={(taskId) => {
                      showConfirm(
                        'מחיקת משימה',
                        'האם אתה בטוח שברצונך למחוק את המשימה לצמיתות?',
                        () => deleteTask(taskId)
                      );
                    }}
                    onUpdateColor={updateCustomerColor}
                    onPrint={() => printCustomerReport(customer)}
                    onEdit={() => setEditingCustomer(customer)}
                    onDelete={() => {
                      showConfirm(
                        'מחיקת לקוח',
                        `האם אתה בטוח שברצונך למחוק את הלקוח ${customer.name}? כל המשימות שלו יימחקו גם כן.`,
                        async () => {
                          await fetch(`/api/customers/${customer.id}`, { method: 'DELETE' });
                          fetchData();
                        }
                      );
                    }}
                  />
                ))}
                
                {customers.length === 0 && !loading && (
                  <div className="text-center py-20 bg-white rounded-2xl border border-dashed border-slate-300">
                    <Users size={48} className="mx-auto text-slate-300 mb-4" />
                    <p className="text-slate-500 font-medium">לא נמצאו לקוחות. התחל בהוספת לקוח חדש או הדבקת רשימה.</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'tasks' && (
            <motion.div 
              key="tasks"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold text-slate-800">כל המשימות</h2>
                <button 
                  onClick={exportToExcel}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg transition-all shadow-md"
                >
                  <FileSpreadsheet size={18} />
                  <span>ייצוא לאקסל</span>
                </button>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <table className="w-full text-right">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-4 font-bold text-slate-700">לקוח</th>
                      <th className="p-4 font-bold text-slate-700">משימה</th>
                      <th className="p-4 font-bold text-slate-700">אחראי</th>
                      <th className="p-4 font-bold text-slate-700">סטטוס</th>
                      <th className="p-4 font-bold text-slate-700">תאריך יעד</th>
                      <th className="p-4 font-bold text-slate-700">תזכורת</th>
                      <th className="p-4 font-bold text-slate-700">נוצר ב-</th>
                      <th className="p-4 font-bold text-slate-700">פעולות</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tasks.map(task => (
                      <tr key={task.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 font-medium text-[#1e40af]">{task.customer_name}</td>
                        <td className="p-4 text-slate-600">{task.description}</td>
                        <td className="p-4 text-slate-600">{task.employee_name || '-'}</td>
                        <td className="p-4">
                          <span className={cn(
                            "px-2 py-1 rounded-full text-xs font-bold",
                            task.status === 'open' ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
                          )}>
                            {task.status === 'open' ? 'פתוח' : 'סגור'}
                          </span>
                        </td>
                        <td className="p-4 text-slate-500 text-sm">
                          {task.due_date ? (
                            <span className={cn(
                              "font-bold",
                              task.status === 'open' && new Date(task.due_date) < new Date() ? "text-red-600" : "text-slate-600"
                            )}>
                              {format(new Date(task.due_date), 'dd/MM/yyyy')}
                            </span>
                          ) : '-'}
                        </td>
                        <td className="p-4 text-slate-500 text-sm">
                          {task.reminder_at ? format(new Date(task.reminder_at), 'dd/MM/yyyy HH:mm') : '-'}
                        </td>
                        <td className="p-4 text-slate-500 text-sm">
                          {task.created_at ? format(new Date(task.created_at), 'dd/MM/yyyy') : '-'}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <button onClick={() => setEditingTask(task)} className="p-2 text-slate-400 hover:text-[#1e40af] transition-colors">
                              <Edit2 size={16} />
                            </button>
                            <button onClick={() => toggleTaskStatus(task.id, task.status)} className="p-2 text-slate-400 hover:text-emerald-600 transition-colors">
                              {task.status === 'open' ? <Circle size={16} /> : <CheckCircle2 size={16} />}
                            </button>
                            <button 
                              onClick={() => {
                                showConfirm(
                                  'מחיקת משימה',
                                  'האם אתה בטוח שברצונך למחוק את המשימה לצמיתות?',
                                  () => deleteTask(task.id)
                                );
                              }}
                              className="p-2 text-slate-400 hover:text-red-500 transition-colors"
                              title="מחק"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {tasks.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-10 text-center text-slate-400">
                          לא נמצאו משימות.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {activeTab === 'employees' && (
            <motion.div 
              key="employees"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold text-slate-800">ניהול צוות</h2>
                <button 
                  onClick={() => setShowAddEmployee(true)}
                  className="flex items-center gap-2 bg-[#1e40af] hover:bg-[#1e3a8a] text-white px-4 py-2 rounded-lg transition-all shadow-md"
                >
                  <UserPlus size={18} />
                  <span>הוסף עובד</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {employees.map(emp => (
                  <div key={emp.id} className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-600 font-bold">
                        {emp.name[0]}
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-800">{emp.name}</h3>
                        <p className="text-sm text-slate-500">{emp.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => setEditingEmployee(emp)}
                        className="p-2 text-slate-400 hover:text-[#1e40af] transition-colors"
                      >
                        <Edit2 size={18} />
                      </button>
                      <button 
                        onClick={() => {
                          showConfirm(
                            'מחיקת עובד',
                            'האם אתה בטוח שברצונך למחוק את העובד?',
                            async () => {
                              await fetch(`/api/employees/${emp.id}`, { method: 'DELETE' });
                              fetchData();
                            }
                          );
                        }}
                        className="text-slate-400 hover:text-red-500 transition-colors"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                ))}
                {employees.length === 0 && (
                  <div className="col-span-full text-center py-10 text-slate-400">
                    לא נמצאו עובדים.
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'settings' && (
            <motion.div 
              key="settings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="max-w-2xl mx-auto"
            >
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                    <SettingsIcon size={24} className="text-[#1e40af]" />
                    <span>הגדרות מערכת</span>
                  </h2>
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded">גרסה: 1.0.7 (מרץ 2026)</span>
                    <button 
                      onClick={() => {
                        // Force clear cache and reload by adding a timestamp
                        window.location.href = window.location.origin + window.location.pathname + '?v=' + Date.now();
                      }} 
                      className="text-[9px] text-blue-600 hover:underline flex items-center gap-1"
                    >
                      <RefreshCw size={10} />
                      רענון כפוי
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  {/* Backup Settings - Moved Up */}
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
                    <h3 className="font-bold text-slate-700 text-sm flex items-center gap-2">
                      <FileJson size={18} />
                      <span>גיבוי מקומי (קובץ)</span>
                    </h3>
                    <div className="flex items-center gap-2 mb-2">
                      <input 
                        type="checkbox"
                        id="web-backup"
                        checked={!!settings?.web_auto_download}
                        onChange={e => setSettings(s => s ? {...s, web_auto_download: e.target.checked ? 1 : 0} : null)}
                        className="w-4 h-4 rounded border-slate-300 text-[#1e40af] focus:ring-[#1e40af]"
                      />
                      <label htmlFor="web-backup" className="text-xs font-bold text-slate-700">הורדת קובץ גיבוי אוטומטית (כל 5 דקות - בדפדפן)</label>
                    </div>
                    <div className="flex items-center gap-2 mb-2">
                      <input 
                        type="checkbox"
                        id="local-backup"
                        checked={!!settings?.local_backup_enabled}
                        onChange={e => setSettings(s => s ? {...s, local_backup_enabled: e.target.checked ? 1 : 0} : null)}
                        className="w-4 h-4 rounded border-slate-300 text-[#1e40af] focus:ring-[#1e40af]"
                      />
                      <label htmlFor="local-backup" className="text-xs font-bold text-slate-700">גיבוי מקומי אוטומטי (כל 5 דקות - בגרסת Windows בלבד)</label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button 
                        onClick={exportToJson}
                        className="flex items-center justify-center gap-2 bg-slate-600 text-white py-2 rounded-lg text-xs font-bold hover:bg-slate-700 transition-all"
                      >
                        <Download size={14} />
                        <span>ייצא לקובץ ידנית</span>
                      </button>
                      <label className="flex items-center justify-center gap-2 bg-white border border-slate-600 text-slate-600 py-2 rounded-lg text-xs font-bold hover:bg-slate-50 transition-all cursor-pointer">
                        <Upload size={14} />
                        <span>ייבא מקובץ</span>
                        <input type="file" accept=".json" onChange={importFromJson} className="hidden" />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-sm font-bold text-slate-700">שם השולח</label>
                      <input 
                        type="text" 
                        value={settings?.sender_name || ''} 
                        onChange={e => setSettings(s => s ? {...s, sender_name: e.target.value} : null)}
                        className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-[#1e40af] outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-bold text-slate-700">כתובת למענה (Reply-To)</label>
                      <input 
                        type="email" 
                        value={settings?.reply_to || ''} 
                        onChange={e => setSettings(s => s ? {...s, reply_to: e.target.value} : null)}
                        className="w-full p-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-[#1e40af] outline-none"
                      />
                    </div>
                  </div>

                  <div className="p-4 bg-blue-50 rounded-xl border border-blue-100 space-y-4">
                    <h3 className="font-bold text-[#1e40af] text-sm">הגדרות שרת דוא"ל (SMTP)</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <input 
                        placeholder="SMTP Host"
                        value={settings?.smtp_host || ''} 
                        onChange={e => setSettings(s => s ? {...s, smtp_host: e.target.value} : null)}
                        className="p-2 border border-slate-200 rounded-lg bg-white"
                      />
                      <input 
                        placeholder="Port"
                        type="number"
                        value={settings?.smtp_port || ''} 
                        onChange={e => {
                          const val = e.target.value;
                          setSettings(s => s ? {...s, smtp_port: val ? parseInt(val) : 0} : null);
                        }}
                        className="p-2 border border-slate-200 rounded-lg bg-white"
                      />
                      <input 
                        placeholder="Username"
                        value={settings?.smtp_user || ''} 
                        onChange={e => setSettings(s => s ? {...s, smtp_user: e.target.value} : null)}
                        className="p-2 border border-slate-200 rounded-lg bg-white"
                      />
                      <input 
                        placeholder="Password"
                        type="password"
                        value={settings?.smtp_pass || ''} 
                        onChange={e => setSettings(s => s ? {...s, smtp_pass: e.target.value} : null)}
                        className="p-2 border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-100 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-emerald-700 text-sm flex items-center gap-2">
                        <FileSpreadsheet size={18} />
                        <span>גיבוי לגוגל שיטס</span>
                      </h3>
                      {!googleConnected ? (
                        <button 
                          onClick={handleGoogleLogin}
                          disabled={!googleConfigured}
                          className={cn(
                            "text-xs px-3 py-1 rounded-full font-bold transition-colors",
                            googleConfigured 
                              ? "bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-100" 
                              : "bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed"
                          )}
                        >
                          {googleConfigured ? 'התחבר לגוגל' : 'חסר Client ID'}
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-emerald-600 font-bold">מחובר</span>
                          <button 
                            onClick={handleGoogleLogout}
                            className="text-[10px] text-red-500 hover:underline"
                          >
                            התנתק
                          </button>
                        </div>
                      )}
                    </div>

                    {!googleConfigured && (
                      <div className="p-3 bg-red-50 border border-red-100 rounded-lg mb-4">
                        <p className="text-[10px] text-red-700 font-bold leading-relaxed">
                          ⚠️ חסרים נתוני התחברות (Client ID/Secret). 
                          עליך להגדיר אותם בהגדרות ה-AI Studio תחת Environment Variables.
                        </p>
                      </div>
                    )}

                    <div className="p-2 bg-blue-50 border border-blue-100 rounded-lg space-y-1 mb-4">
                      <label className="text-[10px] font-bold text-blue-800">כתובת חזרה (Redirect URI) להעתקה לגוגל:</label>
                      <div className="flex items-center gap-2">
                        <input 
                          type="text" 
                          readOnly 
                          value={`${window.location.origin}/api/auth/google/callback`}
                          className="flex-1 bg-white border border-blue-200 rounded p-1 text-[10px] font-mono"
                        />
                        <button 
                          onClick={() => {
                            navigator.clipboard.writeText(`${window.location.origin}/api/auth/google/callback`);
                            showAlert('הצלחה', 'הכתובת הועתקה ללוח');
                          }}
                          className="p-1 text-blue-600 hover:bg-blue-100 rounded"
                          title="העתק כתובת"
                        >
                          <Copy size={14} />
                        </button>
                        <a 
                          href="https://console.cloud.google.com/apis/credentials" 
                          target="_blank" 
                          rel="noreferrer"
                          className="p-1 text-blue-600 hover:bg-blue-100 rounded flex items-center gap-1 text-[10px] font-bold"
                        >
                          <ExternalLink size={14} />
                          פתח גוגל
                        </a>
                      </div>
                    </div>

                    {googleConnected && (
                      <div className="space-y-4">
                        <div className="space-y-1">
                          <label className="text-xs font-bold text-emerald-800">מזהה גיליון (Spreadsheet ID)</label>
                          <input 
                            type="text" 
                            placeholder="יווצר אוטומטית בגיבוי הראשון"
                            value={settings?.google_spreadsheet_id || ''} 
                            onChange={e => setSettings(s => s ? {...s, google_spreadsheet_id: e.target.value} : null)}
                            className="w-full p-2 border border-emerald-200 rounded-lg bg-white text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <input 
                            type="checkbox"
                            id="auto-backup"
                            checked={!!settings?.google_auto_backup}
                            onChange={e => setSettings(s => s ? {...s, google_auto_backup: e.target.checked ? 1 : 0} : null)}
                            className="w-4 h-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <label htmlFor="auto-backup" className="text-xs font-bold text-emerald-800">גיבוי אוטומטי (בכל שינוי משמעותי)</label>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button 
                            onClick={exportToSheets}
                            className="flex items-center justify-center gap-2 bg-emerald-600 text-white py-2 rounded-lg text-xs font-bold hover:bg-emerald-700 transition-all"
                          >
                            <CloudUpload size={14} />
                            <span>גבה עכשיו</span>
                          </button>
                          <button 
                            onClick={importFromSheets}
                            className="flex items-center justify-center gap-2 bg-white border border-emerald-600 text-emerald-600 py-2 rounded-lg text-xs font-bold hover:bg-emerald-50 transition-all"
                          >
                            <RefreshCw size={14} />
                            <span>שחזר מהגיליון</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <button 
                    onClick={async () => {
                      if (!settings) return;
                      await fetch('/api/settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(settings)
                      });
                      showAlert('הצלחה', 'ההגדרות נשמרו בהצלחה!');
                    }}
                    className="w-full flex items-center justify-center gap-2 bg-[#1e40af] hover:bg-[#1e3a8a] text-white py-3 rounded-xl transition-all font-bold shadow-md"
                  >
                    <Save size={20} />
                    <span>שמור הגדרות</span>
                  </button>

                  {user?.role === 'admin' && (
                    <div className="mt-12 pt-8 border-t border-slate-200">
                      <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-2">
                          <Lock className="text-[#1e40af]" size={20} />
                          <h3 className="text-lg font-bold text-slate-800">ניהול משתמשים וסיסמאות</h3>
                        </div>
                        <button 
                          onClick={() => setShowAddUser(true)}
                          className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg transition-all font-bold text-xs"
                        >
                          <Plus size={14} />
                          <span>הוסף משתמש</span>
                        </button>
                      </div>

                      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                        <table className="w-full text-right text-sm">
                          <thead className="bg-slate-50 border-b border-slate-200">
                            <tr>
                              <th className="p-3 font-bold text-slate-600">שם משתמש</th>
                              <th className="p-3 font-bold text-slate-600">תפקיד</th>
                              <th className="p-3 font-bold text-slate-600">פעולות</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {users.map(u => (
                              <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                                <td className="p-3 font-medium text-slate-800">{u.username}</td>
                                <td className="p-3">
                                  <span className={cn(
                                    "px-2 py-0.5 rounded text-[10px] font-bold",
                                    u.role === 'admin' ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"
                                  )}>
                                    {u.role === 'admin' ? 'מנהל' : 'משתמש'}
                                  </span>
                                </td>
                                <td className="p-3">
                                  <button 
                                    onClick={() => {
                                      showConfirm(
                                        'מחיקת משתמש',
                                        `האם אתה בטוח שברצונך למחוק את המשתמש ${u.username}?`,
                                        () => handleDeleteUser(u.id)
                                      );
                                    }}
                                    className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-all"
                                    title="מחק משתמש"
                                    disabled={u.id === user.id}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Modals */}
      <AnimatePresence>
        {showAddUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-slate-800">הוספת משתמש חדש</h3>
                <button onClick={() => setShowAddUser(false)} className="p-2 hover:bg-slate-100 rounded-full">
                  <X size={20} />
                </button>
              </div>
              <form onSubmit={handleAddUser} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600">שם משתמש</label>
                  <input 
                    type="text" 
                    required
                    value={newUser.username}
                    onChange={e => setNewUser({...newUser, username: e.target.value})}
                    className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1e40af]"
                    placeholder="הזן שם משתמש"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600">סיסמה</label>
                  <input 
                    type="password" 
                    required
                    value={newUser.password}
                    onChange={e => setNewUser({...newUser, password: e.target.value})}
                    className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1e40af]"
                    placeholder="הזן סיסמה"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600">תפקיד</label>
                  <select 
                    value={newUser.role}
                    onChange={e => setNewUser({...newUser, role: e.target.value as 'user' | 'admin'})}
                    className="w-full p-3 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#1e40af] bg-white"
                  >
                    <option value="user">משתמש רגיל</option>
                    <option value="admin">מנהל מערכת</option>
                  </select>
                </div>
                <button 
                  type="submit"
                  className="w-full bg-[#1e40af] text-white py-3 rounded-xl font-bold hover:bg-[#1e3a8a] transition-all shadow-lg mt-4"
                >
                  צור משתמש
                </button>
              </form>
            </motion.div>
          </div>
        )}

        {showBulkImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xl font-bold text-slate-800">הדבקת רשימת לקוחות</h3>
              <button onClick={() => setShowBulkImport(false)} className="text-slate-400 hover:text-slate-600"><X size={24} /></button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-500">הדבק כאן רשימה (שם לקוח ופרטים מופרדים בטאב או שורה חדשה):</p>
              <textarea 
                value={bulkText}
                onChange={e => setBulkText(e.target.value)}
                placeholder="לקוח א	פרטים א&#10;לקוח ב	פרטים ב"
                className="w-full h-64 p-4 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#1e40af] outline-none font-mono text-sm"
              />
              <div className="flex justify-end gap-2">
                <button onClick={() => setShowBulkImport(false)} className="px-6 py-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">ביטול</button>
                <button onClick={handleBulkImport} className="px-6 py-2 bg-[#1e40af] text-white rounded-lg hover:bg-[#1e3a8a] transition-colors font-bold">ייבוא רשימה</button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
      </AnimatePresence>

      {/* Edit Task Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <h3 className="text-xl font-bold text-slate-800">עריכת משימה</h3>
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">תיאור המשימה</label>
                <textarea 
                  value={editingTask.description}
                  onChange={e => setEditingTask({...editingTask, description: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">אחראי</label>
                <select 
                  value={editingTask.employee_id || ''}
                  onChange={e => setEditingTask({...editingTask, employee_id: e.target.value ? parseInt(e.target.value) : null})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                >
                  <option value="">בחר עובד...</option>
                  {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">תזכורת</label>
                <input 
                  type="datetime-local"
                  value={editingTask.reminder_at ? editingTask.reminder_at.slice(0, 16) : ''}
                  onChange={e => setEditingTask({...editingTask, reminder_at: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">תאריך יעד</label>
                <input 
                  type="date"
                  value={editingTask.due_date ? editingTask.due_date.slice(0, 10) : ''}
                  onChange={e => setEditingTask({...editingTask, due_date: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <button onClick={() => setEditingTask(null)} className="px-4 py-2 text-slate-600">ביטול</button>
              <button 
                onClick={async () => {
                  await fetch(`/api/tasks/${editingTask.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(editingTask)
                  });
                  setEditingTask(null);
                  fetchData();
                  triggerAutoBackupIfEnabled();
                }}
                className="px-6 py-2 bg-[#1e40af] text-white rounded-lg font-bold"
              >
                שמור שינויים
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Edit Customer Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <h3 className="text-xl font-bold text-slate-800">{editingCustomer.id === 0 ? 'לקוח חדש' : 'עריכת לקוח'}</h3>
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">שם הלקוח</label>
                <input 
                  type="text"
                  value={editingCustomer.name}
                  onChange={e => setEditingCustomer({...editingCustomer, name: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">פרטים</label>
                <textarea 
                  value={editingCustomer.details}
                  onChange={e => setEditingCustomer({...editingCustomer, details: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <button onClick={() => setEditingCustomer(null)} className="px-4 py-2 text-slate-600">ביטול</button>
              <button 
                onClick={async () => {
                  if (editingCustomer.id === 0) {
                    await fetch('/api/customers', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(editingCustomer)
                    });
                  } else {
                    await fetch(`/api/customers/${editingCustomer.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(editingCustomer)
                    });
                  }
                  setEditingCustomer(null);
                  fetchData();
                  triggerAutoBackupIfEnabled();
                }}
                className="px-6 py-2 bg-[#1e40af] text-white rounded-lg font-bold"
              >
                {editingCustomer.id === 0 ? 'הוסף לקוח' : 'שמור שינויים'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editingEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <h3 className="text-xl font-bold text-slate-800">עריכת עובד</h3>
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">שם העובד</label>
                <input 
                  type="text"
                  value={editingEmployee.name}
                  onChange={e => setEditingEmployee({...editingEmployee, name: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">אימייל</label>
                <input 
                  type="email"
                  value={editingEmployee.email}
                  onChange={e => setEditingEmployee({...editingEmployee, email: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <button onClick={() => setEditingEmployee(null)} className="px-4 py-2 text-slate-600">ביטול</button>
              <button 
                onClick={async () => {
                  await fetch(`/api/employees/${editingEmployee.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(editingEmployee)
                  });
                  setEditingEmployee(null);
                  fetchData();
                }}
                className="px-6 py-2 bg-[#1e40af] text-white rounded-lg font-bold"
              >
                שמור שינויים
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Add Employee Modal */}
      {showAddEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-4"
          >
            <h3 className="text-xl font-bold text-slate-800">הוספת עובד חדש</h3>
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">שם העובד</label>
                <input 
                  type="text"
                  value={newEmployee.name}
                  onChange={e => setNewEmployee({...newEmployee, name: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                  placeholder="שם מלא"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-bold text-slate-700">אימייל</label>
                <input 
                  type="email"
                  value={newEmployee.email}
                  onChange={e => setNewEmployee({...newEmployee, email: e.target.value})}
                  className="w-full p-2 border border-slate-200 rounded-lg"
                  placeholder="email@example.com"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-4">
              <button onClick={() => setShowAddEmployee(false)} className="px-4 py-2 text-slate-600">ביטול</button>
              <button 
                onClick={async () => {
                  if (!newEmployee.name || !newEmployee.email) return;
                  await fetch('/api/employees', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newEmployee)
                  });
                  setNewEmployee({ name: '', email: '' });
                  setShowAddEmployee(false);
                  fetchData();
                }}
                className="px-6 py-2 bg-[#1e40af] text-white rounded-lg font-bold"
              >
                הוסף עובד
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Alert Modal */}
      {alertConfig?.show && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 text-center space-y-4"
          >
            <h3 className="text-xl font-bold text-slate-800">{alertConfig.title}</h3>
            <p className="text-slate-600">{alertConfig.message}</p>
            <button 
              onClick={() => setAlertConfig(null)}
              className="w-full py-2 bg-[#1e40af] text-white rounded-lg font-bold"
            >
              אישור
            </button>
          </motion.div>
        </div>
      )}

      {/* Confirm Modal */}
      {confirmConfig?.show && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 text-center space-y-4"
          >
            <h3 className="text-xl font-bold text-slate-800">{confirmConfig.title}</h3>
            <p className="text-slate-600">{confirmConfig.message}</p>
            <div className="flex gap-2">
              <button 
                onClick={() => setConfirmConfig(null)}
                className="flex-1 py-2 bg-slate-100 text-slate-600 rounded-lg font-bold"
              >
                ביטול
              </button>
              <button 
                onClick={() => {
                  confirmConfig.onConfirm();
                  setConfirmConfig(null);
                }}
                className="flex-1 py-2 bg-red-500 text-white rounded-lg font-bold"
              >
                אישור
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-4 py-2 rounded-lg transition-all font-medium",
        active ? "bg-blue-50 text-[#1e40af]" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function CustomerCard({ 
  customer, 
  tasks, 
  employees, 
  onAddTask, 
  onToggleTask, 
  onEditTask,
  onDeleteTask,
  onUpdateColor,
  onPrint,
  onEdit,
  onDelete,
  isSelected,
  onSelect
}: { 
  customer: Customer, 
  tasks: Task[], 
  employees: Employee[],
  onAddTask: (cid: number, desc: string, eid?: number, rem?: string, due?: string) => Promise<void> | void,
  onToggleTask: (tid: number, status: string) => Promise<void> | void,
  onEditTask: (task: Task) => void,
  onDeleteTask: (tid: number) => void,
  onUpdateColor: (cid: number, color: string) => Promise<void> | void,
  onPrint: () => void,
  onEdit: () => void,
  onDelete: () => void,
  isSelected: boolean,
  onSelect: (selected: boolean) => void,
  key?: React.Key
}) {
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<number | undefined>();
  const [reminderAt, setReminderAt] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const colors = [
    { name: 'ללא', value: 'transparent' },
    { name: 'כחול', value: '#dbeafe' },
    { name: 'חום', value: '#f5e6d3' },
    { name: 'תכלת', value: '#e0f2fe' },
    { name: 'צהוב', value: '#fef9c3' },
    { name: 'אדום', value: '#fee2e2' },
  ];

  return (
    <div 
      className={cn(
        "rounded-2xl shadow-sm border overflow-hidden transition-all hover:shadow-md",
        isSelected ? "border-[#1e40af] ring-2 ring-[#1e40af]/20" : "border-slate-200"
      )}
      style={{ 
        backgroundColor: customer.color !== 'transparent' ? customer.color : 'white',
        borderRight: customer.color !== 'transparent' ? `8px solid rgba(0,0,0,0.1)` : undefined 
      }}
    >
      <div className="p-4 md:p-6 flex flex-col md:flex-row gap-6">
        <div className="md:w-1/3 space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-start gap-3">
              <input 
                type="checkbox" 
                checked={isSelected}
                onChange={(e) => onSelect(e.target.checked)}
                className="mt-1.5 w-5 h-5 rounded border-slate-300 text-[#1e40af] focus:ring-[#1e40af]"
              />
              <div>
                <h3 className="text-xl font-bold text-slate-800">
                  {customer.name}
                </h3>
                <p className="text-sm text-slate-600 mt-1">{customer.details || 'אין פרטים נוספים'}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={onEdit} className="p-2 text-slate-500 hover:text-[#1e40af] transition-colors"><Edit2 size={16} /></button>
              <button onClick={onPrint} className="p-2 text-slate-500 hover:text-[#1e40af] transition-colors"><Printer size={16} /></button>
              <button onClick={onDelete} className="p-2 text-slate-500 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {colors.map(c => (
              <button 
                key={c.value}
                onClick={() => onUpdateColor(customer.id, c.value)}
                className={cn(
                  "w-6 h-6 rounded-full border border-slate-200 transition-transform hover:scale-110",
                  customer.color === c.value && "ring-2 ring-slate-400 ring-offset-2"
                )}
                style={{ backgroundColor: c.value === 'transparent' ? '#fff' : c.value }}
                title={c.name}
              />
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-slate-700 flex items-center gap-2">
              <FileText size={18} className="text-[#1e40af]" />
              <span>משימות ({tasks.length})</span>
            </h4>
            <button 
              onClick={() => setShowAdd(!showAdd)}
              className="text-sm font-bold text-[#1e40af] hover:underline flex items-center gap-1"
            >
              {showAdd ? <X size={14} /> : <Plus size={14} />}
              <span>{showAdd ? 'סגור' : 'משימה חדשה'}</span>
            </button>
          </div>

          <div className="space-y-2">
            {tasks.map(task => (
              <div key={task.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100 group">
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => onToggleTask(task.id, task.status)}
                    className={cn(
                      "transition-colors",
                      task.status === 'open' ? "text-slate-300 hover:text-emerald-500" : "text-emerald-500"
                    )}
                  >
                    {task.status === 'open' ? <Circle size={20} /> : <CheckCircle2 size={20} />}
                  </button>
                  <div className={cn(task.status === 'closed' && "line-through text-slate-400")}>
                    <p className="font-medium text-slate-700">{task.description}</p>
                    <div className="flex items-center gap-3 mt-1">
                      {task.employee_name && (
                        <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-bold">
                          {task.employee_name}
                        </span>
                      )}
                      {task.reminder_at && (
                        <span className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Bell size={10} />
                          {format(new Date(task.reminder_at), 'dd/MM HH:mm')}
                        </span>
                      )}
                      {task.due_date && (
                        <span className={cn(
                          "text-[10px] flex items-center gap-1 font-bold",
                          task.status === 'open' && new Date(task.due_date) < new Date() ? "text-red-500" : "text-slate-400"
                        )}>
                          <FileText size={10} />
                          יעד: {format(new Date(task.due_date), 'dd/MM')}
                        </span>
                      )}
                      {task.created_at && (
                        <span className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Plus size={10} />
                          נוצר: {format(new Date(task.created_at), 'dd/MM')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button 
                    onClick={() => onEditTask(task)}
                    className="p-1.5 text-slate-400 hover:text-[#1e40af] transition-colors"
                    title="עריכה"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button 
                    onClick={() => onDeleteTask(task.id)}
                    className="p-1.5 text-slate-400 hover:text-red-500 transition-colors"
                    title="מחיקה"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}

            {showAdd && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="p-4 bg-blue-50 rounded-xl border border-blue-100 space-y-3"
              >
                <textarea 
                  placeholder="תיאור המשימה..."
                  value={newTaskDesc}
                  onChange={e => setNewTaskDesc(e.target.value)}
                  className="w-full p-2 border border-blue-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#1e40af]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select 
                    value={selectedEmployee || ''}
                    onChange={e => setSelectedEmployee(e.target.value ? parseInt(e.target.value) : undefined)}
                    className="p-2 border border-blue-200 rounded-lg text-xs bg-white"
                  >
                    <option value="">בחר עובד...</option>
                    {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                  </select>
                  <input 
                    type="datetime-local"
                    value={reminderAt}
                    onChange={e => setReminderAt(e.target.value)}
                    className="p-2 border border-blue-200 rounded-lg text-xs bg-white"
                  />
                  <input 
                    type="date"
                    value={dueDate}
                    onChange={e => setDueDate(e.target.value)}
                    className="p-2 border border-blue-200 rounded-lg text-xs bg-white"
                    placeholder="תאריך יעד"
                  />
                </div>
                <button 
                  onClick={async () => {
                    if (newTaskDesc) {
                      try {
                        await onAddTask(customer.id, newTaskDesc, selectedEmployee, reminderAt, dueDate);
                        setNewTaskDesc('');
                        setSelectedEmployee(undefined);
                        setReminderAt('');
                        setDueDate('');
                        setShowAdd(false);
                      } catch (err) {
                        console.error('CustomerCard add task error:', err);
                      }
                    }
                  }}
                  className="w-full bg-[#1e40af] text-white py-2 rounded-lg text-sm font-bold hover:bg-[#1e3a8a] transition-colors"
                >
                  הוסף משימה
                </button>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
