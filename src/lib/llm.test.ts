import { describe, expect, it } from 'vitest';
import { callValidated, extractJsonObject, type LlmCall } from './llm';
import { z } from 'zod';

const schema = z.object({ answer: z.string() });
const request = { system: 'test', user: 'return JSON', model: 'fake', maxTokens: 10 };

describe('LLM JSON handling', () => {
  it('extracts balanced JSON from prose and code fences', () => {
    expect(extractJsonObject('Here you go:\n```json\n{"answer":"ok"}\n```')).toBe('{"answer":"ok"}');
    expect(extractJsonObject('prefix {"nested":{"text":"}"}} suffix')).toBe('{"nested":{"text":"}"}}');
    expect(extractJsonObject('no object here')).toBeNull();
  });

  it('accepts fenced valid JSON on the first attempt', async () => {
    const llm: LlmCall = async () => ({ content: '```json\n{"answer":"ok"}\n```' });
    const result = await callValidated(request, schema, llm);
    expect(result).toMatchObject({ ok: true, attempts: 1, data: { answer: 'ok' } });
  });

  it('attaches a JSON Schema derived from the validator to LLM requests', async () => {
    let attachedSchema: Record<string, unknown> | undefined;
    const llm: LlmCall = async (nextRequest) => {
      attachedSchema = nextRequest.responseSchema?.schema;
      return { content: '{"answer":"ok"}' };
    };
    await callValidated(request, schema, llm);
    expect(attachedSchema).toMatchObject({
      type: 'object',
      properties: { answer: { type: 'string' } },
      required: ['answer'],
      additionalProperties: false,
    });
  });

  it('retries malformed JSON and includes validation errors in the next request', async () => {
    const seenUsers: string[] = [];
    let calls = 0;
    const llm: LlmCall = async (nextRequest) => {
      seenUsers.push(nextRequest.user);
      calls += 1;
      return { content: calls === 1 ? '{bad json}' : '{"answer":"fixed"}' };
    };
    const result = await callValidated(request, schema, llm);
    expect(result).toMatchObject({ ok: true, attempts: 2, data: { answer: 'fixed' } });
    expect(seenUsers[1]).toContain('invalid JSON');
  });

  it('retries schema-invalid JSON twice and returns a typed failure', async () => {
    let calls = 0;
    let lastUser = '';
    const llm: LlmCall = async (nextRequest) => {
      calls += 1;
      lastUser = nextRequest.user;
      return { content: '{"answer":12}' };
    };
    const result = await callValidated(request, schema, llm);
    expect(result).toMatchObject({ ok: false, attempts: 3 });
    expect(calls).toBe(3);
    expect(lastUser).toContain('validation');
  });
});
