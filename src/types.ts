export interface Employee {
  id: number;
  name: string;
  email: string;
}

export interface Customer {
  id: number;
  name: string;
  details: string;
  color: string;
}

export interface Task {
  id: number;
  customer_id: number;
  employee_id: number | null;
  description: string;
  status: 'open' | 'closed';
  reminder_at: string | null;
  due_date: string | null;
  reminder_sent: number;
  created_at: string;
  customer_name?: string;
  employee_name?: string;
  employee_email?: string;
}

export interface Settings {
  sender_name: string;
  reply_to: string;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_pass: string;
  google_spreadsheet_id?: string;
  google_auto_backup?: number;
  local_backup_enabled?: number;
  web_auto_download?: number;
}

export interface User {
  id: number;
  username: string;
  role: 'admin' | 'user';
  password?: string;
}
