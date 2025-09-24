
// Estructura: {
//   userId: {
//     mensajes: [{ from: 'usuario', text: 'hola' }],
//     lastActivity: Date.now()
//   }
// }

import { userStore } from "../utils/userQueueManager.js";

export function registrarMensaje(userId, mensaje, agente = null) {
  if (!userStore.has(userId)) {
    userStore.set(userId, { mensajes: [], lastActivity: Date.now() });
  }

  const entry = userStore.get(userId);
  entry.mensajes.push({ from: 'usuario', text: mensaje });
  if (agente) entry.mensajes.push({ from: 'agente', text: agente });
  entry.lastActivity = Date.now();
}
