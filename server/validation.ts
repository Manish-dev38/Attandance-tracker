import { z } from 'zod'

export const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
export const period = z.number().int().min(1).max(99)

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
})

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1),
})

export const subjectBase = z.object({
  name: z.string().trim().min(1, 'Enter a subject name').max(100),
  code: z.string().trim().min(1, 'Enter a subject code').max(40),
  requiredPercentage: z.number().min(0).max(100).default(75),
  historicalHeld: z.number().int().min(0).default(0),
  historicalAttended: z.number().int().min(0).default(0),
  remainingClasses: z.number().int().min(0).default(0),
  examDate: dateKey.nullable().optional(),
})

export const subjectSchema = subjectBase.refine((s) => s.historicalAttended <= s.historicalHeld, {
  message: 'Historical attended cannot exceed historical held',
  path: ['historicalAttended'],
})

export const subjectPatchSchema = subjectBase.partial()

export const attendanceSchema = z.object({
  subjectId: z.string().uuid(),
  attendanceDate: dateKey,
  periodNumber: period,
  status: z.enum(['Present', 'Absent', 'Cancelled']),
})

export const attendanceUpdateSchema = attendanceSchema.partial().extend({
  status: z.enum(['Present', 'Absent', 'Cancelled']).optional(),
})

export const timetableSchema = z.object({
  weekday: z.number().int().min(1).max(6),
  periodNumber: period,
  subjectId: z.string().uuid().nullable().optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  isActive: z.boolean().default(true),
  isClass: z.boolean().default(true),
  blockLabel: z.string().trim().max(80).nullable().optional(),
  room: z.string().trim().max(60).nullable().optional(),
  semesterId: z.string().uuid().optional(),
})

export const semesterSchema = z.object({
  name: z.string().trim().min(1).max(100),
  startDate: dateKey,
  endDate: dateKey,
  defaultRoom: z.string().trim().max(60).nullable().optional(),
  isActive: z.boolean().default(false),
})

export const periodTimeSchema = z.object({
  periodNumber: z.number().int().min(0).max(99),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  isBreak: z.boolean().default(false),
  label: z.string().trim().max(60).nullable().optional(),
})

export const pasteSchema = z.object({ text: z.string().min(1) })

export const screentimeSyncSchema = z.object({
  date: dateKey,
  apps: z.array(z.object({
    packageName: z.string().trim().min(1).max(200),
    appLabel: z.string().trim().min(1).max(120),
    minutes: z.number().int().min(0).max(1440),
  })).max(300),
})

export const holidaySchema = z.object({
  holidayDate: dateKey,
  description: z.string().trim().max(160).default(''),
})

export const closeDaySchema = z.object({ attendanceDate: dateKey })

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data)
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? 'Invalid input'
    const error = new Error(message) as Error & { status?: number }
    error.status = 400
    throw error
  }
  return result.data
}
