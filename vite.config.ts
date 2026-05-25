import { ChatGoogle } from '@langchain/google/node'
import { createAgent, tool } from 'langchain'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { z } from 'zod'

type ChatMessage = {
  role: 'user' | 'model'
  text: string
}

function geminiChatPlugin(apiKey?: string): Plugin {
  const tools = [
    tool(
      ({ expression }) => {
        if (!/^[\d\s+\-*/().%]+$/.test(expression)) {
          return 'Only digits, parentheses, decimals, and + - * / % operators are allowed.'
        }

        const value = Function(`"use strict"; return (${expression})`)() as unknown
        return Number.isFinite(value)
          ? `${expression} = ${value}`
          : 'The expression did not produce a finite number.'
      },
      {
        name: 'calculator',
        description: 'Evaluate simple arithmetic expressions.',
        schema: z.object({
          expression: z
            .string()
            .describe('A basic arithmetic expression, such as "24 * (3 + 2)".'),
        }),
      },
    ),
    tool(
      ({ timeZone }) => {
        const zone = timeZone || 'Asia/Calcutta'
        return new Intl.DateTimeFormat('en-US', {
          dateStyle: 'full',
          timeStyle: 'long',
          timeZone: zone,
        }).format(new Date())
      },
      {
        name: 'current_datetime',
        description: 'Get the current date and time for a requested IANA time zone.',
        schema: z.object({
          timeZone: z
            .string()
            .optional()
            .describe('IANA time zone, for example "Asia/Calcutta" or "America/New_York".'),
        }),
      },
    ),
    tool(
      ({ topic, minutes }) => {
        const block = Math.max(10, Math.floor(minutes / 3))
        return [
          `Study plan for ${topic} (${minutes} minutes):`,
          `1. ${block} min: Review the core idea and write down unknown terms.`,
          `2. ${block} min: Work through examples or practice questions.`,
          `3. ${minutes - block * 2} min: Summarize from memory and list next steps.`,
        ].join('\n')
      },
      {
        name: 'study_plan',
        description: 'Create a compact study plan for a topic and available time.',
        schema: z.object({
          topic: z.string().describe('The subject or skill to study.'),
          minutes: z
            .number()
            .int()
            .min(10)
            .max(480)
            .describe('Available study time in minutes.'),
        }),
      },
    ),
    tool(
      () =>
        'This app is a Gemini-style chat interface running a LangChain agent with tools for arithmetic, current time, and study planning.',
      {
        name: 'app_capabilities',
        description: 'Explain what this local chat app and agent can do.',
        schema: z.object({}),
      },
    ),
  ]

  const getMessageContent = (message: unknown) => {
    const content = (message as { content?: unknown }).content

    if (typeof content === 'string') {
      return content
    }

    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === 'string') {
            return part
          }

          if (
            typeof part === 'object' &&
            part !== null &&
            'text' in part &&
            typeof part.text === 'string'
          ) {
            return part.text
          }

          return ''
        })
        .filter(Boolean)
        .join('\n')
    }

    return ''
  }

  const sendJson = (
    response: import('node:http').ServerResponse,
    statusCode: number,
    payload: unknown,
  ) => {
    response.statusCode = statusCode
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify(payload))
  }

  const readBody = async (request: import('node:http').IncomingMessage) => {
    const chunks: Buffer[] = []

    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }

    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
      messages?: ChatMessage[]
    }
  }

  const handleChat = async (
    request: import('node:http').IncomingMessage,
    response: import('node:http').ServerResponse,
  ) => {
    if (request.method !== 'POST') {
      sendJson(response, 405, { error: 'Use POST for chat requests.' })
      return
    }

    if (!apiKey) {
      sendJson(response, 500, {
        error: 'Missing GEMINI_API_KEY. Add it to a local .env file.',
      })
      return
    }

    try {
      const body = await readBody(request)
      const messages = body.messages?.filter((message) => message.text.trim())

      if (!messages?.length) {
        sendJson(response, 400, { error: 'Send at least one message.' })
        return
      }

      const model = new ChatGoogle({
        apiKey,
        model: 'gemini-2.5-flash',
        maxRetries: 2,
      })
      const agent = createAgent({
        model,
        tools,
        systemPrompt:
          'You are a concise, helpful AI agent in a Gemini-style chat app. Use tools when they can make the answer more accurate. Do not mention hidden implementation details unless asked.',
      })
      const result = await agent.invoke({
        messages: messages.map((message) => ({
          role: message.role === 'model' ? 'assistant' : 'user',
          content: message.text,
        })),
      })
      const finalMessage = [...result.messages]
        .reverse()
        .find((message) => message.getType() === 'ai')
      const text = finalMessage ? getMessageContent(finalMessage) : ''

      sendJson(response, 200, { text })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gemini request failed.'
      sendJson(response, 500, { error: message })
    }
  }

  return {
    name: 'gemini-chat-api',
    configureServer(server) {
      server.middlewares.use('/api/chat', handleChat)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/chat', handleChat)
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react(), geminiChatPlugin(env.GEMINI_API_KEY)],
  }
})
