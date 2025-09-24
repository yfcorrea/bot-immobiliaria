// Memoria por usuario (solo texto relevante para criterios)
export const userMessages = new Map();

// Función para guardar un mensaje en la memoria del usuario
export function addToMemory(userId, role, text) {
  if (!userMessages.has(userId)) {
    userMessages.set(userId, []);
  }
  userMessages.get(userId).push({ role, text });

  // 🔄 Opcional: limitar memoria a los últimos 10 mensajes
  if (userMessages.get(userId).length > 10) {
    userMessages.set(userId, userMessages.get(userId).slice(-10));
  }
}

// Función para obtener historial del usuario en formato LLM
export function getMemoryMessages(userId) {
  return (userMessages.get(userId) || []).map(m => ({
    role: m.role,
    content: m.text
  }));
}
