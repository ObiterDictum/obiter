import { z } from 'zod'

function validateUrl(
  value: string,
  context: z.RefinementCtx,
  allowHttp: boolean,
) {
  if (/\p{Cc}/u.test(value)) {
    context.addIssue({
      code: 'custom',
      message: 'URL must not contain control characters.',
    })
    return
  }
  try {
    const url = new URL(value)
    const validProtocol = allowHttp
      ? url.protocol === 'http:' || url.protocol === 'https:'
      : url.protocol === 'https:'
    if (!validProtocol || url.username !== '' || url.password !== '') {
      context.addIssue({
        code: 'custom',
        message: allowHttp
          ? 'URL must use HTTP or HTTPS without embedded credentials.'
          : 'URL must use HTTPS without embedded credentials.',
      })
    }
  } catch {
    context.addIssue({ code: 'custom', message: 'URL must be valid.' })
  }
}

export const secureHttpsUrlSchema = z.string().superRefine((value, context) => {
  validateUrl(value, context, false)
})

export const httpOrHttpsUrlSchema = z.string().superRefine((value, context) => {
  validateUrl(value, context, true)
})
