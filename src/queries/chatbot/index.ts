
/**
 * DrBulja AI Chatbot
 *
 * Central exports for internal chatbot modules.
 *
 * Architecture:
 * EmDash Published Content
 *   -> Portable Text
 *   -> Scientific Chunks
 *   -> Gemini Embedding
 *   -> Cloudflare Vectorize + D1 FTS5 + D1 Graph
 *   -> Weighted Reciprocal Rank Fusion
 *
 * Server-side only.
 */

// ============================================
// 1. Authentication
// ============================================

export {
  validSyncToken,
  requireSyncAuth,
} from "./auth";

// ============================================
// 2. EmDash Published Content
// ============================================

export {
  CONTENT_COLLECTIONS,
  isChatCollection,
  sourceTable,
  getNextPublishedDocument,
  isPublishedRevision,
} from "./extract-content";

export type {
  ChatCollection,
  PublishedDocument,
} from "./extract-content";

// ============================================
// 3. Published Content Preparation
// ============================================

export {
  extractScientificSections,
} from "./portable-text";

export type {
  ScientificSection,
} from "./portable-text";

export {
  createTextChunks,
} from "./chunker";

export type {
  TextChunk,
  ChunkOptions,
} from "./chunker";

// ============================================
// 4. Gemini Embedding API
// ============================================

export {
  GEMINI_EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
  GeminiEmbeddingError,
  documentEmbeddingInput,
  queryEmbeddingInput,
  createGeminiEmbedding,
} from "./gemini-embedding";

// ============================================
// 5. Cloudflare Vectorize
// ============================================

export {
  upsertChunkVector,
  deleteChunkVectors,
  searchChunkVectors,
} from "./vectorize";

// ============================================
// 6. Evidence-backed D1 Graph
// ============================================

export {
  normalizeGraphTerm,
  extractGraphEntities,
  indexChatbotGraphChunk,
  searchGraphChunks,
  runGraphBackfillBatch,
} from "./graph";

export type {
  GraphEntityKind,
  GraphEntity,
  GraphRankedMatch,
  GraphSearchResult,
  GraphChunkInput,
} from "./graph";

// ============================================
// 7. Hybrid Retrieval
// ============================================

export {
  HYBRID_RRF_K,
  extractKeywordTerms,
  buildKeywordMatchQuery,
  buildStrictKeywordMatchQuery,
  fuseHybridRanks,
  rerankHybridCandidates,
  searchHybridChunks,
} from "./hybrid-search";

export type {
  RankedSearchMatch,
  HybridRankedCandidate,
  HybridRerankDocument,
  HybridChunk,
  HybridSearchDiagnostics,
  HybridSearchResult,
} from "./hybrid-search";

export {
  detectAnswerMode,
  selectEvidenceContexts,
} from "./evidence";

export type {
  ChatbotAnswerMode,
  SelectedEvidenceSource,
  SelectedEvidenceContext,
  EvidenceSelectionDiagnostics,
  EvidenceSelection,
  EvidenceSelectionOptions,
} from "./evidence";

export {
  CHATBOT_RESPONSE_LANGUAGES,
  isChatbotResponseLanguage,
  detectQuestionLanguage,
} from "./response-language";

export type {
  ChatbotResponseLanguage,
} from "./response-language";

// ============================================
// 8. Privacy-preserving model usage metrics
// ============================================

export {
  recordChatbotModelUsage,
  summarizeChatbotUsage,
  sharedQuestionCount,
} from "./usage";

export type {
  ChatbotTokenUsage,
  ChatbotModelUsageInput,
  ChatbotUsageSample,
  ChatbotUsageSummary,
} from "./usage";

// ============================================
// 9. Exact structured questions
// ============================================

export {
  CHATBOT_LOCALES,
  isChatbotLocale,
  detectPublishedCountQuestion,
  formatPublishedCountAnswer,
  answerPublishedCountQuestion,
} from "./structured-query";

export type {
  PublishedCountIntent,
  PublishedCollectionCount,
  PublishedCountAnswer,
  ChatbotLocale,
} from "./structured-query";

// ============================================
// 10. Indexing and Synchronization
// ============================================

export {
  syncNextPublishedDocument,
  pruneUnpublishedChunks,
} from "./sync";

export type {
  ChatbotBindings,
  SyncOptions,
} from "./sync";

export {
  runScheduledChatbotSync,
} from "./scheduled-sync";

export type {
  ScheduledChatbotBindings,
  ScheduledChatbotSyncOptions,
} from "./scheduled-sync";

export { beginConversationTurn, finishConversationTurn, parseConversationId } from "./conversations";
export type { ConversationOutcome, ConversationTurnHandle } from "./conversations";
