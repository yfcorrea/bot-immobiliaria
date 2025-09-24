import axios from 'axios'

export const sendTypingIndicatorMeta = async ({ phoneNumberId, messageId, token }) => {
  try {
    const url = `https://graph.facebook.com/v18.0/${phoneNumberId}/messages`

    const body = {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
      typing_indicator: {
        type: 'text'
      }
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }

    await axios.post(url, body, { headers })
  } catch (err) {
    console.error('❌ Error enviando typing indicator:', err.response?.data || err.message)
  }
}
