import { z, type ZodType } from 'zod';

export const LLM_MAX_RETRIES = 2;

export type LlmRequest = {
  system: string;
  user: string;
  model: string;
  maxTokens: number;
  responseSchema?: { name: string; schema: Record<string, unknown> };
};

export type LlmUsage = { promptTokens?: number; completionTokens?: number; costUsd?: number };
export type LlmResponse = { content: string; model?: string; usage?: LlmUsage };
export type LlmCall = (request: LlmRequest) => Promise<LlmResponse>;

export type ValidatedResult<T> =
  | { ok: true; data: T; model?: string; usage?: LlmUsage; attempts: number }
  | { ok: false; error: string; model?: string; usage?: LlmUsage; attempts: number };

export async function callValidated<T>(
  request: LlmRequest,
  schema: ZodType<T>,
  llm: LlmCall,
): Promise<ValidatedResult<T>> {
  let responseSchema: LlmRequest['responseSchema'];
  try {
    responseSchema = {
      name: 'contract_analysis',
      schema: z.toJSONSchema(schema) as Record<string, unknown>,
    };
  } catch {
    // Some Zod constructs cannot be represented by JSON Schema. The normal
    // prompt plus runtime Zod validation remains the safe fallback.
  }

  let lastError = 'No response received.';
  let lastModel: string | undefined;
  let lastUsage: LlmUsage | undefined;

  for (let attempt = 1; attempt <= LLM_MAX_RETRIES + 1; attempt += 1) {
    let response: LlmResponse;
    try {
      const retryUser = attempt === 1
        ? request.user
        : `${request.user}\n\nYour previous response failed validation: ${lastError}\nReturn corrected JSON only.`;
      response = await llm({ ...request, responseSchema, user: retryUser });
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'LLM call failed.';
      if (attempt === LLM_MAX_RETRIES + 1) {
        return { ok: false, error: lastError, model: lastModel, usage: lastUsage, attempts: attempt };
      }
      continue;
    }

    lastModel = response.model ?? request.model;
    lastUsage = mergeUsage(lastUsage, response.usage);
    const extracted = extractJsonObject(response.content);
    if (extracted === null) {
      lastError = 'Response did not contain a balanced JSON object.';
      continue;
    }

    let json: unknown;
    try {
      json = JSON.parse(extracted) as unknown;
    } catch {
      lastError = 'Response contained invalid JSON.';
      continue;
    }

    const parsed = schema.safeParse(json);
    if (parsed.success) {
      return { ok: true, data: parsed.data, model: lastModel, usage: lastUsage, attempts: attempt };
    }
    lastError = z.prettifyError(parsed.error);
  }

  return {
    ok: false,
    error: lastError,
    model: lastModel,
    usage: lastUsage,
    attempts: LLM_MAX_RETRIES + 1,
  };
}

export function extractJsonObject(text: string): string | null {
  const unfenced = text
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = unfenced.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < unfenced.length; index += 1) {
    const char = unfenced[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return unfenced.slice(start, index + 1);
    }
  }
  return null;
}

export function createOpenRouterLlm(config: {
  apiKey: string;
  referer?: string;
  title?: string;
  supportsStructuredOutput?: (model: string) => boolean;
}): LlmCall {
  return async (request) => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    };
    if (config.referer) headers['HTTP-Referer'] = config.referer;
    if (config.title) headers['X-Title'] = config.title;

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: request.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        temperature: 0,
        max_tokens: request.maxTokens,
        ...(config.supportsStructuredOutput?.(request.model) && request.responseSchema
          ? {
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: request.responseSchema.name,
                  strict: true,
                  schema: request.responseSchema.schema,
                },
              },
              provider: { data_collection: 'deny', require_parameters: true },
            }
          : { provider: { data_collection: 'deny' } }),
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 400);
      throw new Error(`OpenRouter request failed (${response.status})${detail ? `: ${detail}` : '.'}`);
    }

    const payload: unknown = await response.json();
    const parsed = openRouterResponseSchema.safeParse(payload);
    if (!parsed.success) throw new Error('OpenRouter returned an unexpected response shape.');
    const first = parsed.data.choices[0];
    if (!first?.message.content) throw new Error('OpenRouter returned an empty response.');
    return {
      content: first.message.content,
      model: parsed.data.model,
      usage: {
        promptTokens: parsed.data.usage?.prompt_tokens,
        completionTokens: parsed.data.usage?.completion_tokens,
        costUsd: parsed.data.usage?.cost,
      },
    };
  };
}

const openRouterResponseSchema = z.object({
  model: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional(), cost: z.number().optional() }).optional(),
});

function mergeUsage(previous?: LlmUsage, next?: LlmUsage): LlmUsage | undefined {
  if (!previous && !next) return undefined;
  return {
    promptTokens: (previous?.promptTokens ?? 0) + (next?.promptTokens ?? 0),
    completionTokens: (previous?.completionTokens ?? 0) + (next?.completionTokens ?? 0),
    costUsd: (previous?.costUsd ?? 0) + (next?.costUsd ?? 0),
  };
}
