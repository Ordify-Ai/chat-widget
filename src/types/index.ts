import { CSSProperties } from 'react'

export interface AttachmentItem {
  id: string
  name: string
  type: 'image' | 'document'
  url: string
  content_type: string
  size?: number
  /** Local data URL preview for images before upload completes */
  preview?: string
}

export interface ToolActivity {
  label: string
  status: 'running' | 'completed' | 'error'
  toolName?: string
}

export interface Message {
  id: string
  content: string
  role: 'user' | 'assistant'
  timestamp: Date
  sessionId?: string
  attachments?: AttachmentItem[]
  toolActivity?: ToolActivity
}

export interface Session {
  id: string
  name: string
  agentConfig: {
    type: 'chat' | 'adk_agent'
    settings: any
  }
  userId: string
  createdAt: string
  updatedAt: string
  status: 'active' | 'archived'
  lastMessage?: Message
  summary?: {
    title_summary: string
    session_summary: string
    key_topics: string[]
    action_items: string[]
    last_summarized_at: string
    summary_version: number
  }
}

export interface Agent {
  id: string
  name: string
  role: string
  description: string
  goal: string
  tools: string[]
  mcp_servers: string[]
  owner_type: 'user' | 'public'
  is_user_agent: boolean
}

export interface OrdifyConfig {
  agentId: string
  apiKey?: string
  publishableKey?: string
  apiBaseUrl?: string
  mode?: 'floating' | 'embedded'
  position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  theme?: 'light' | 'dark' | 'auto'
  placeholder?: string
  height?: string | number
  width?: string | number
  className?: string
  // Customization options
  chatName?: string
  primaryColor?: string
  backgroundColor?: string
  textColor?: string
  borderRadius?: string | number
  showHeader?: boolean
  resizable?: boolean
  minHeight?: string | number
  maxHeight?: string | number
  // Header customization
  glassEffect?: boolean // Enable glass morphism effect
  darkMode?: boolean // Force dark/light mode
  // Agent image
  agentImage?: string // URL or path to agent avatar image (shown in header and next to assistant messages)
  // Button styling
  buttonStyle?: CSSProperties
  buttonText?: string // Added for customizable button text
  chatWindowStyle?: CSSProperties
  // Callbacks
  onMessage?: (message: Message) => void
  onError?: (error: Error) => void
  onClose?: () => void
  onSessionCreated?: (sessionId: string) => void
  // Auto-start
  initialMessage?: string
  initialContext?: string
  // Session management
  sessionId?: string
  // Welcome screen and quick questions
  quickQuestions?: string[]
  welcomeMessage?: string
  welcomeImage?: string
  /** File attachments (requires publishableKey; uploads go to POST /widget/attachments) */
  enableAttachments?: boolean
  maxAttachmentSizeMB?: number
  maxAttachments?: number
  /** MIME types allowed client-side (server enforces its own list) */
  allowedAttachmentTypes?: string[]
  /**
   * When true, sends `use_thinking: true` on chat requests so the backend uses
   * the thinking model path (slower, deeper). Default is false (standard path).
   */
  useThinking?: boolean
  /**
   * When true with a publishable key, the widget sends `enable_image_generation: true` on chat requests
   * so the model may use image generation. When false or omitted, the widget sends `false` and generation
   * is disabled for that embed.
   */
  enableImageGeneration?: boolean
}

export interface UseOrdifyChatReturn {
  messages: Message[]
  sendMessage: (content: string, context?: string, attachments?: AttachmentItem[]) => Promise<void>
  uploadAttachment: (file: File) => Promise<AttachmentItem>
  exportMessagePdf: (content: string, filename?: string) => Promise<void>
  isLoading: boolean
  error: string | null
  clearError: () => void
  sessionId: string | null
  isOpen: boolean
  setIsOpen: (open: boolean) => void
  hasSessionStarted: boolean
}

export interface StreamingResponse {
  text: string
  sessionId: string
  type: 'stream' | 'done' | 'tool' | 'error'
  agentName?: string
  /** When true, `text` is the full visible reply so far, not a delta. */
  replace?: boolean
  toolName?: string
  toolDisplayName?: string
  toolStatus?: string
  duration_ms?: number
  duration_seconds?: number
  retry_attempt?: number
}

export interface ApiError {
  detail: string
  status_code?: number
}

export interface OrdifyApiClientConfig {
  apiKey?: string
  publishableKey?: string
  apiBaseUrl: string
  agentId: string
  useThinking?: boolean
  /** Publishable-key chat only; sent as `enable_image_generation` (server uses this alone to allow the image tool). */
  enableImageGeneration?: boolean
}

export interface ChatRequest {
  message: string
  sessionId?: string
  context?: string
  attachments?: AttachmentWire[]
  use_document_understanding?: boolean
  use_thinking?: boolean
  /** Widget publishable chat: sent as `enable_image_generation` (server allows the image tool only when true). */
  enable_image_generation?: boolean
}

/** Wire shape for FastAPI AttachmentInfo (snake_case fields) */
export interface AttachmentWire {
  id?: string
  name: string
  url?: string | null
  content_type: string
  oauth_token?: string | null
  size?: number | null
  type?: string | null
  preview?: string | null
}

export interface ChatResponse {
  sessionId: string
  messages: Message[]
}
