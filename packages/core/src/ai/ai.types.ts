export type AiProviderKind = 'ollama' | 'openai' | 'openai-compatible' | 'gemini';

export interface AiConfig {
  readonly provider: AiProviderKind;
  readonly model: string;
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxContextChars: number;
  readonly remoteConsentProviders?: readonly AiProviderKind[];
}

export type CredentialSource = 'none' | 'env' | 'keychain' | 'missing';

export interface EffectiveAiConfig {
  readonly configured: boolean;
  readonly provider: AiProviderKind | null;
  readonly model: string | null;
  readonly baseUrl: string | null;
  readonly isRemote: boolean;
  readonly timeoutMs: number;
  readonly maxContextChars: number;
  readonly configPath: string;
  readonly credentialSource: CredentialSource;
  readonly remoteConsentGranted: boolean;
}

export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface GenerationRequest {
  readonly messages: readonly ChatMessage[];
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
}

export interface GenerationResponse {
  readonly text: string;
  readonly provider: AiProviderKind;
  readonly model: string;
  readonly durationMs: number;
}

export interface ProviderHealthCheck {
  readonly available: boolean;
  readonly modelAvailable: boolean | null;
  readonly message: string;
}

export interface GenerationProvider {
  readonly kind: AiProviderKind;
  readonly model: string;
  readonly isRemote: boolean;
  generate(request: GenerationRequest): Promise<GenerationResponse>;
  checkAvailability(signal?: AbortSignal): Promise<ProviderHealthCheck>;
}

export interface RelationshipSummary {
  readonly name: string;
  readonly kind: string;
  readonly filePath: string;
  readonly startLine: number | null;
}

export interface ExplanationContext {
  readonly nodeId: string;
  readonly name: string;
  readonly kind: string;
  readonly filePath: string;
  readonly startLine: number | null;
  readonly endLine: number | null;
  readonly isExported: boolean;
  readonly sourceSnippet: string;
  readonly sourceTruncated: boolean;
  readonly callers: readonly RelationshipSummary[];
  readonly callees: readonly RelationshipSummary[];
  readonly imports: readonly RelationshipSummary[];
  readonly importedBy: readonly RelationshipSummary[];
  readonly parent: readonly RelationshipSummary[];
  readonly inheritance: readonly RelationshipSummary[];
  readonly unresolvedCount: number;
}

export interface ExplanationResult {
  readonly explanation: string;
  readonly provider: AiProviderKind;
  readonly model: string;
  readonly isRemote: boolean;
  readonly durationMs: number;
  readonly contextTruncated: boolean;
  readonly relationshipsIncluded: number;
  readonly secretsRedacted: boolean;
  readonly redactionCount: number;
}

export interface CredentialStore {
  readonly name: string;
  isSupported(): boolean;
  get(account: string): Promise<string | null>;
  set(account: string, secret: string): Promise<boolean>;
  remove(account: string): Promise<boolean>;
}
