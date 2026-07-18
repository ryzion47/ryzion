import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export function createAiProvider(apiKey: string) {
  const provider = createOpenAICompatible({
    name: "openrouter",
    baseURL: "https://openrouter.ai/api/v1",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
    },
  });

  return (modelId: string) => {
    // Map the legacy gemini-3 preview model to standard OpenRouter gemini-2.5-flash
    const resolvedModel = modelId === "google/gemini-3-flash-preview"
      ? "google/gemini-2.5-flash"
      : modelId;
    return provider(resolvedModel);
  };
}

