import cron from 'node-cron';
import { userStore } from "../utils/userQueueManager.js";

import { createSheetEntry } from './sheetsUtils.js';
import { chat } from './geminiText.js';

// 👉 Procesa la conversación y devuelve { resumen, estado }
async function generarResumen(userId, cita = 'No agendada', extra = {}) {
  const data = userStore.get(userId);
  if (!data) {
    return { resumen: 'Sin información suficiente', estado: 'Lead' };
  }

  const textoFormateado = data.mensajes
    .map(m => (m.from === 'usuario' ? '🧑 Usuario: ' : '🤖 Agente: ') + m.text)
    .join('\n');

  const prompt = `
Analiza esta conversación entre un cliente y una asesora de imbuebles:

${textoFormateado}

Devuélvelo en este formato:
Next Action: [Dame un resumen de la conversacion y lo que quiere el cliente. y su interes]
Estatus: [Lead, Prospecto o Cliente]
  `;

  try {
    const resultado = await chat(prompt, textoFormateado);
    const resumen = resultado.match(/Next Action:\s*(.+)/i)?.[1]?.trim() || 'Sin resumen';
    const estado = resultado.match(/Estatus:\s*(.+)/i)?.[1]?.trim() || 'Lead';

    const dateChat = new Date().toLocaleDateString('es-CO');
    const phone = extra.phone || userId; // si mandas otro número, lo usa en Sheets

    const nombre = extra.name || 'No registrado';
    const email = extra.email || 'No proporcionado';

    // antes de llamar a createSheetEntry
let fecha = '';
let hora = '';

if (cita instanceof Date) {
  fecha = cita.toLocaleDateString('es-CO', { timeZone: 'America/Bogota' });
  hora = cita.toLocaleTimeString('es-CO', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/Bogota'
  });
} else if (typeof cita === 'string' && cita) {
  const fechaTmp = new Date(cita);
  if (!isNaN(fechaTmp)) {
    fecha = fechaTmp.toLocaleDateString('es-CO', { timeZone: 'America/Bogota' });
    hora = fechaTmp.toLocaleTimeString('es-CO', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'America/Bogota'
    });
  }
}

// llamada nueva
await createSheetEntry(
  dateChat,        // fecha/hora del chat
  fecha,        // nueva columna fecha
  hora,         // nueva columna hora
  resumen,         // nextAction
  estado,          // status
  nombre,
  email,
  phone
);
    console.log(`✅ Resumen generado y guardado para ${userId}`);

    userStore.delete(userId);

    return { resumen, estado };
  } catch (err) {
    console.error(`❌ Error generando resumen para ${userId}:`, err);
    return { resumen: 'Sin información suficiente', estado: 'Lead' };
  }
}

// 👉 Cron que usa la función
cron.schedule('* * * * *', async () => {
  const ahora = Date.now();
  const INACTIVIDAD_MS = 5 * 60 * 1000;

  for (const [userId, data] of userStore.entries()) {
    if (ahora - data.lastActivity > INACTIVIDAD_MS) {
      console.log(`⏰ Usuario ${userId} inactivo. Generando resumen...`);
      await generarResumen(userId);
    }
  }
});

// 👉 Llamable desde cualquier flujo
export async function obtenerResumenDesdeCache(userId, cita, extra) {
  return await generarResumen(userId, cita, extra);
}
