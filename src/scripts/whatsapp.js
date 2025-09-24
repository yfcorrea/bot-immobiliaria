// whatsapp.js
import axios from 'axios'
import FormData from 'form-data'
import mime from 'mime-types'

const META_TOKEN = process.env.TOKEN_META
const NUMBER_ID = process.env.NUMBER_ID
const GRAPH_BASE = `https://graph.facebook.com/v23.0`

// ✅ Subir binario a WhatsApp → devuelve media_id
export async function uploadToWhatsApp(buffer, filename) {
  const url = `${GRAPH_BASE}/${NUMBER_ID}/media`
  const form = new FormData()

  const contentType =
    mime.lookup(filename) || 'application/octet-stream' // ej: image/jpeg, image/png, image/webp

  form.append('file', buffer, {
    filename,
    contentType,
    knownLength: buffer.length
  })
  form.append('messaging_product', 'whatsapp')

  const { data } = await axios.post(url, form, {
    headers: {
      Authorization: `Bearer ${META_TOKEN}`,
      ...form.getHeaders()
    },
    maxBodyLength: Infinity,
    maxContentLength: Infinity
  })

  // data = { id: 'MEDIA_ID' }
  return data.id
}

// ✅ Enviar texto directo (por si quieres)
export async function sendText(to, text) {
  const url = `${GRAPH_BASE}/${NUMBER_ID}/messages`
  const payload = {
    messaging_product: 'whatsapp',
    to: String(to).replace(/\D/g, ''), // solo dígitos
    type: 'text',
    text: { body: text }
  }
  const { data } = await axios.post(url, payload, {
    headers: { Authorization: `Bearer ${META_TOKEN}` }
  })
  return data?.messages?.[0]?.id
}

// ✅ Enviar imagen por media_id + caption
export async function sendImageById(to, mediaId, caption) {
  const url = `${GRAPH_BASE}/${NUMBER_ID}/messages`
  const payload = {
    messaging_product: 'whatsapp',
    to: String(to).replace(/\D/g, ''),
    type: 'image',
    image: {
      id: String(mediaId),
      caption: caption || ''
    }
  }
  const { data } = await axios.post(url, payload, {
    headers: { Authorization: `Bearer ${META_TOKEN}` }
  })
  return data?.messages?.[0]?.id
}