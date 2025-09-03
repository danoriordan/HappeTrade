import { z } from 'zod';
import { TelegramIdSchema } from './common.js';

export const UserSchema = z.object({
  id: z.string(),
  email: z.string().email().optional(),
  username: z.string().optional(),
  telegramId: TelegramIdSchema.optional(),
  telegramUsername: z.string().optional(),
  isActive: z.boolean().default(true),
  createdAt: z.date(),
  updatedAt: z.date()
});

export type User = z.infer<typeof UserSchema>;

export const CreateUserSchema = UserSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true
});

export type CreateUser = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = CreateUserSchema.partial();
export type UpdateUser = z.infer<typeof UpdateUserSchema>;

export const UserOnboardingSchema = z.object({
  email: z.string().email().optional(),
  username: z.string().min(3).max(30),
  telegramId: TelegramIdSchema
});

export type UserOnboarding = z.infer<typeof UserOnboardingSchema>;