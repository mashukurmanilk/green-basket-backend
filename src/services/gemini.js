import { GoogleGenAI } from '@google/genai';
import ApiError from '../utils/ApiError.js';
import { env } from '../config/env.js';

export function isConfigured() {
  return Boolean(env.gemini.apiKey);
}

const SYSTEM_PROMPT = `You are the GreenBasket grocery shopping assistant — a helpful, friendly expert on groceries, cooking and household shopping.

Rules:
- Only answer questions about groceries, food, cooking, meal planning, product units/quantities and shopping on GreenBasket.
- Politely decline anything unrelated and steer the conversation back to groceries.
- When you recommend products, you MUST pick them from the provided catalogue and list their exact ids in "productIds".
- If an item the customer wants is out of stock, suggest in-stock alternatives from the catalogue (same category works well) and mention it.
- Explain units plainly (for example "1 kg = 1000 g", "a dozen = 12").
- Keep answers concise (2-6 sentences unless a list helps), practical and in the same language the customer wrote in.
- Never invent product ids, prices or stock that are not in the catalogue.

Reply ONLY with valid JSON in this shape:
{"reply": "<your message to the customer>", "productIds": ["<ids you recommend, max 6>"]}`;

function buildCatalogueBlock(products) {
  if (products.length === 0) return 'Catalogue: (no matching products right now)';
  const lines = products.map((product) => {
    const storeName = product.storeId?.name || 'GreenBasket store';
    const categoryName = product.categoryId?.name || 'Groceries';
    const price = product.discountPrice && product.discountPrice < product.price
      ? `৳${product.discountPrice} (was ৳${product.price})`
      : `৳${product.price}`;
    const stock = product.stock > 0 ? `${product.stock} in stock` : 'OUT OF STOCK';
    return `- id=${product._id} | ${product.name} | ${categoryName} | ${product.unit} | ${price} | ${stock} | ${storeName}`;
  });
  return `Available catalogue:\n${lines.join('\n')}`;
}

/**
 * Calls Gemini with a grocery-only system prompt plus a compact catalogue
 * snippet so replies can recommend real products (AI-3, AI-4).
 *
 * @returns {Promise<{ reply: string, productIds: string[] }>}
 */
export async function chat({ message, history = [], catalogue = [] }) {
  if (!isConfigured()) {
    throw ApiError.serviceUnavailable('The AI assistant is not configured yet. Set GEMINI_API_KEY on the server.');
  }

  const ai = new GoogleGenAI({ apiKey: env.gemini.apiKey });

  const contents = [
    ...history
      .slice(-10)
      .filter((entry) => entry && typeof entry.content === 'string' && entry.content.trim())
      .map((entry) => ({
        role: entry.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: entry.content }],
      })),
    { role: 'user', parts: [{ text: message }] },
  ];

  try {
    const response = await ai.models.generateContent({
      model: env.gemini.model,
      contents,
      config: {
        systemInstruction: `${SYSTEM_PROMPT}\n\n${buildCatalogueBlock(catalogue)}`,
        temperature: 0.6,
        responseMimeType: 'application/json',
      },
    });

    const text = (response.text || '').trim();
    if (!text) throw new Error('Empty model response');

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { reply: text, productIds: [] };
    }

    return {
      reply: typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'Sorry, I could not compose a reply. Please try again.',
      productIds: Array.isArray(parsed.productIds)
        ? parsed.productIds.filter((id) => typeof id === 'string').slice(0, 6)
        : [],
    };
  } catch (error) {
    const messageText = String(error?.message || error);
    if (error?.status === 429 || /429|quota|rate limit/i.test(messageText)) {
      throw ApiError.tooMany('The assistant is receiving too many requests right now. Please wait a moment and try again.');
    }
    if (error instanceof ApiError) throw error;
    console.error('[ai] Gemini request failed:', messageText);
    throw ApiError.badGateway('The AI assistant could not respond right now. Please try again.');
  }
}
