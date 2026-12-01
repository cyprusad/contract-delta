/** Models permitted for external API calls in this prototype. */
export function isApprovedModel(model: string): boolean {
  const normalized = model.trim().toLowerCase();
  return [
    /^google\/gemini-(?:2\.5|3\.1)-flash-lite(?::|$)/,
    /^deepseek\//,
    /^z-ai\//,
    /^zhipuai\//,
    /^moonshotai\//,
  ].some((pattern) => pattern.test(normalized));
}

export const APPROVED_MODELS_MESSAGE =
  'Use Gemini Flash Lite, DeepSeek, GLM (z-ai or zhipuai), or Kimi (moonshotai). Claude and OpenAI model APIs are disabled for this project.';
