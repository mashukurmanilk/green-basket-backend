import { z } from 'zod';

export const uploadImageSchema = z.object({
  image: z
    .string()
    .min(20, 'Provide a valid image payload')
    .max(9_500_000, 'Image is too large (max ~7 MB)'),
});
