import { z } from "zod";

export const CreateTaskSchema = z.object({
  question: z.string().min(1).max(1000),
  files: z.array(z.string()).optional(),
});

export const ChatMessageSchema = z.object({
  message: z.string().min(1).max(5000),
});

export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type ChatMessageInput = z.infer<typeof ChatMessageSchema>;
