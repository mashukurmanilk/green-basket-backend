import { z } from 'zod';
import { str } from './helpers.js';

export const chatSchema = z.object({
  message: str(z.string().trim().min(1, 'Message cannot be empty').max(2000)),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});
