import ApiError from '../utils/ApiError.js';
import { env } from '../config/env.js';

// Keeps the payload inside the 10 MB JSON body limit (~7 MB binary image).
const MAX_BASE64_LENGTH = 9_500_000;

function extractBase64(input) {
  if (typeof input !== 'string') return null;
  const dataUrlMatch = input.match(/^data:image\/[a-z0-9.+-]+;base64,([\s\S]+)$/i);
  const payload = dataUrlMatch ? dataUrlMatch[1] : input;
  const cleaned = payload.replace(/\s/g, '');
  if (!cleaned || cleaned.length > MAX_BASE64_LENGTH) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) return null;
  return cleaned;
}

/**
 * Uploads an image (base64 string or data URL) to ImgBB from the server so the
 * host key never reaches the client (decision #12).
 */
export async function uploadImage(imageInput) {
  if (!env.imgbbApiKey) {
    throw ApiError.serviceUnavailable('Image upload is not configured on this server');
  }

  const base64 = extractBase64(imageInput);
  if (!base64) throw ApiError.badRequest('Provide an image as a base64 string or data URL');

  const form = new FormData();
  form.append('image', base64);

  let response;
  try {
    response = await fetch(`https://api.imgbb.com/1/upload?key=${env.imgbbApiKey}`, {
      method: 'POST',
      body: form,
    });
  } catch {
    throw ApiError.serviceUnavailable('Could not reach the image host');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.data?.url) {
    throw ApiError.badGateway('Image host rejected the upload');
  }

  return {
    url: data.data.url,
    displayUrl: data.data.display_url || data.data.url,
    deleteUrl: data.data.delete_url || '',
    width: data.data.width,
    height: data.data.height,
  };
}
