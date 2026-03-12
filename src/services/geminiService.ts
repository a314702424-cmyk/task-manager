import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export const generateSummary = async (customerName: string, tasks: any[]) => {
  const prompt = `
    צור דוח סיכום עבור הלקוח "${customerName}".
    רשימת המשימות:
    ${tasks.map(t => `- ${t.description} (סטטוס: ${t.status === 'open' ? 'פתוח' : 'סגור'}, אחראי: ${t.employee_name || 'לא הוקצה'})`).join('\n')}
    
    הדוח צריך להיות מקצועי, בעברית, ולכלול המלצות להמשך טיפול.
    תחזיר את התשובה בפורמט Markdown.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
  });

  return response.text;
};
