// User types
export type UserRole =
  | 'super_admin'
  | 'руководитель'
  | 'информационный'
  | 'туризм'
  // legacy
  | 'редактор'
  | 'smm'
  | 'документовед'
  | 'мол';

/** New role labels for Users UI */
export const ROLE_OPTIONS: { value: UserRole; label: string; color: string; desc: string }[] = [
  { value: 'super_admin', label: 'Super Admin', color: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30', desc: 'Всё + админка' },
  { value: 'руководитель', label: 'Руководитель', color: 'bg-red-500/20 text-red-400 border-red-500/30', desc: 'Всё кроме админки' },
  { value: 'информационный', label: 'Информационный отдел', color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', desc: 'Всё, свои файлы; контент-план писать можно' },
  { value: 'туризм', label: 'Отдел развития туризма', color: 'bg-purple-500/20 text-purple-400 border-purple-500/30', desc: 'Контент-план только чтение; свои файлы' },
  { value: 'редактор', label: 'Редактор (legacy)', color: 'bg-blue-500/20 text-blue-400 border-blue-500/30', desc: '= информационный' },
  { value: 'smm', label: 'SMM (legacy)', color: 'bg-purple-500/20 text-purple-400 border-purple-500/30', desc: '= информационный' },
  { value: 'документовед', label: 'Документовед (legacy)', color: 'bg-green-500/20 text-green-400 border-green-500/30', desc: '= туризм' },
];

export interface User {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  roles?: string[];
  fullName: string;
  avatar?: string;
  position?: string;
  about?: string;
  status?: string;
  socialLinks?: Record<string, string>;
  lastSeen?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

// Content Plan types
export type ContentStatus = 'черновик' | 'запланирован' | 'опубликован' | 'на_доработку' | 'согласован' | 'утверждён';
export type SocialPlatform = 'telegram' | 'vk' | 'site' | 'max';

export interface ContentPost {
  id: string;
  title: string;
  content: string;
  /** primary platform (legacy = platforms[0]) */
  platform: SocialPlatform;
  /** all platforms this post will be published to */
  platforms: SocialPlatform[];
  status: ContentStatus;
  scheduledDate?: string;
  scheduledAt?: string;
  publishedDate?: string;
  approvedAt?: string;
  finalizedAt?: string;
  rejectionReason?: string;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  images?: string[];
  authorId: string;
  authorName?: string;
  authorAvatar?: string;
  author?: User;
  createdAt: string;
  updatedAt: string;
}

export interface ContentComment {
  id: string;
  postId: string;
  content: string;
  authorId: string;
  authorName?: string;
  authorAvatar?: string;
  createdAt: string;
}

export interface ContentApproval {
  id: string;
  postId: string;
  approverId: string;
  approverName?: string;
  approverAvatar?: string;
  action: 'pending' | 'approved' | 'revision';
  comment: string;
  actedAt?: string;
  createdAt: string;
}

// Materials types
export type MaterialType = 'image' | 'document' | 'video' | 'audio' | 'other';

export interface Material {
  id: string;
  name: string;
  type: MaterialType;
  url: string;
  thumbnailUrl?: string | null;
  size: number;
  mimeType: string;
  folder?: string;
  tags?: string[];
  uploadedBy: string;
  uploader?: User;
  createdAt: string;
  updatedAt: string;
}

// ── Quizzes ──
export type QuizStatus = 'draft' | 'scheduled' | 'conducted';
export type QuizQuestionType = 'open' | 'choice';

export interface QuizOption {
  id?: string;
  text: string;
  imageUrl?: string | null;
  isCorrect?: boolean;
  position?: number;
}

export interface QuizQuestion {
  id?: string;
  type: QuizQuestionType;
  text: string;
  /** Подпись/комментарий мелким шрифтом сразу под вопросом */
  comment?: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  audioUrl?: string | null;
  points?: number;
  position?: number;
  options?: QuizOption[];
  correctText?: string;
}

export interface Quiz {
  id: string;
  title: string;
  description?: string;
  organizer?: string;
  imageUrl?: string | null;
  publicSlug?: string;
  status: QuizStatus;
  startsAt?: string | null;
  endsAt?: string | null;
  afterEndText?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  questions?: QuizQuestion[];
  participantCount?: number;
}

export interface QuizParticipant {
  id: string;
  quizId: string;
  lastName: string;
  firstName: string;
  patronymic?: string;
  phone?: string;
  email?: string;
  startedAt?: string;
  finishedAt?: string;
  score: number;
  totalPoints: number;
  durationMs: number;
}

// API Response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// Dashboard types
export interface DashboardStats {
  totalUsers: number;
  totalPosts: number;
  totalMaterials: number;
  publishedPosts: number;
  scheduledPosts: number;
  recentActivities: Activity[];
}

export interface Activity {
  id: string;
  type: 'post_created' | 'post_published' | 'material_uploaded' | 'user_created';
  description: string;
  userId: string;
  user?: User;
  createdAt: string;
}

// Theme types
export type ThemeName = 'cyber-green' | 'cyber-pink' | 'cyber-blue' | 'cyber-purple' | 'cyber-orange' | 'office-light';

export interface Theme {
  name: ThemeName;
  label: string;
  description: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    glow: string;
    bg: string;
    card: string;
    border: string;
  };
}

// Idea types
export type IdeaType = 'task' | 'idea' | 'problem' | 'goal' | 'note' | 'direction' | 'default';

export const IDEA_TYPE_CONFIG: Record<IdeaType, { label: string; color: string; isHyper?: boolean }> = {
  task: { label: 'Задача', color: '#00ff88' },
  idea: { label: 'Идея', color: '#00d4ff' },
  problem: { label: 'Проблема', color: '#ff8c00' },
  goal: { label: 'Цель', color: '#bf00ff' },
  note: { label: 'Заметка', color: '#eab308' },
  direction: { label: 'Направление', color: '#ff2200', isHyper: true },
  default: { label: 'Без типа', color: '#6b7280' },
};

export interface Idea {
  id: string;
  title: string;
  content?: string;
  type: IdeaType;
  color: string;
  parentId?: string;
  authorId: string;
  authorName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaLink {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  createdAt: string;
}

// Kanban types
export type KanbanStatus = 'queue' | 'in_progress' | 'review' | 'done';
export type KanbanPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface KanbanTask {
  id: string;
  title: string;
  description: string;
  status: KanbanStatus;
  position: number;
  priority: KanbanPriority;
  dueDate?: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export const KANBAN_COLUMNS: { id: KanbanStatus; label: string; color: string }[] = [
  { id: 'queue', label: 'ОЧЕРЕДЬ', color: '#6b7280' },
  { id: 'in_progress', label: 'В РАБОТЕ', color: '#00d4ff' },
  { id: 'review', label: 'ПРОВЕРКА', color: '#eab308' },
  { id: 'done', label: 'ГОТОВО', color: '#00ff88' },
];

// Partners types
export type PartnerType = 'supplier' | 'client' | 'partner';
export type PartnerStatus = 'active' | 'inactive';

export interface Partner {
  id: string;
  name: string;
  type: PartnerType;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  inn: string;
  notes: string;
  status: PartnerStatus;
  createdAt: string;
  updatedAt: string;
}

// Vacation types
export type VacationType = 'annual' | 'sick' | 'unpaid' | 'maternity';
export type VacationStatus = 'pending' | 'approved' | 'rejected';

export interface Vacation {
  id: string;
  userId: string;
  userName?: string;
  userRole?: string;
  startDate: string;
  endDate: string;
  type: VacationType;
  status: VacationStatus;
  approvedBy?: string;
  approverName?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

// Inventory types
export type InventoryType = 'ТМЦ' | 'ОС';
export type InventoryStatus = 'active' | 'written_off' | 'repair';

export interface InventoryItem {
  id: string;
  name: string;
  type: InventoryType;
  description: string;
  quantity: number;
  unit: string;
  location: string;
  responsiblePerson: string;
  serialNumber: string;
  purchaseDate?: string;
  purchasePrice: number;
  status: InventoryStatus;
  createdAt: string;
  updatedAt: string;
}

// Events types
export interface EventItem {
  id: string;
  title: string;
  description: string;
  date?: string | null;
  location: string;
  status: string;
  responsiblePerson: string;
  budget: number;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

// Projects types
export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  startDate: string;
  endDate: string;
  responsiblePerson: string;
  budget: number;
  progress: number;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimelinePoint {
  id: string;
  projectId: string;
  type: string;
  title: string;
  description: string;
  date?: string | null;
  position: number;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  thumbnailPath?: string;
  createdAt: string;
}

// Knowledge base types
export interface KnowledgeArticle {
  id: string;
  title: string;
  content: string;
  category: string;
  tags: string;
  authorId: string;
  authorName: string;
  attachmentCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeAttachment {
  id: string;
  articleId: string;
  type: string;
  url: string;
  filename: string;
  originalName: string;
  size: number;
  uploadedBy: string;
  position: number;
  createdAt: string;
}

// Notification types
export interface Notification {
  id: string;
  userId: string;
  type: 'content_status' | 'content_comment' | 'chat_message' | 'mention';
  title: string;
  body: string;
  link: string;
  isRead: number;
  relatedId?: string;
  senderId?: string;
  senderName?: string;
  senderAvatar?: string;
  createdAt: string;
}

// Chat types
export interface ChatConversation {
  id: string;
  type?: 'private' | 'group' | 'general';
  name?: string;
  avatar?: string;
  description?: string;
  inviteLink?: string;
  user1Id: string;
  user2Id: string;
  otherId?: string;
  otherName?: string;
  otherAvatar?: string;
  otherPosition?: string;
  otherLastSeen?: string;
  lastMessageAt?: string;
  lastMessagePreview?: string;
  unreadCount?: number;
  memberCount?: number;
  isGroup?: boolean;
  isGeneral?: boolean;
  pinned?: number;
  archived?: number;
  isMuted?: number;
  myRole?: string;
  createdAt: string;
}

export interface ChatGroupMember {
  id: string;
  conversationId: string;
  userId: string;
  role: 'admin' | 'member';
  fullName?: string;
  avatar?: string;
  position?: string;
  userRole?: string;
  joinedAt: string;
}

export interface ChatReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
  userName?: string;
  createdAt: string;
}

export interface ChatPinnedMessage {
  id: string;
  conversationId: string;
  messageId: string;
  pinnedBy: string;
  content?: string;
  type?: string;
  senderId?: string;
  senderName?: string;
  messageCreatedAt?: string;
  createdAt: string;
}

export interface ChatReadReceipt {
  id: string;
  conversationId: string;
  userId: string;
  fullName?: string;
  avatar?: string;
  lastReadAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  type: 'text' | 'image' | 'file' | 'audio' | 'poll';
  content: string;
  replyToId?: string;
  replyToContent?: string;
  replyToSenderName?: string;
  mentionedUserIds?: string;
  forwardedFrom?: string;
  editedAt?: string;
  deleted?: number;
  caption?: string;
  isRead: number;
  senderName?: string;
  senderAvatar?: string;
  senderPosition?: string;
  reactions?: ChatReaction[];
  createdAt: string;
}

// ── Registrations ──

export type RegistrationStatus = 'draft' | 'active' | 'closed' | 'archived';

export type FieldType =
  | 'text_short' | 'text_long' | 'email' | 'phone' | 'number' | 'date'
  | 'datetime' | 'time' | 'slider' | 'linear_scale' | 'nps' | 'color'
  | 'select_single' | 'select_multi' | 'dropdown' | 'image_choice' | 'ranking' | 'matrix'
  | 'file' | 'multi_file' | 'signature'
  | 'checkbox' | 'rating'
  | 'url' | 'address' | 'heading' | 'paragraph' | 'divider' | 'page_break'
  | 'map' | 'link_block' | 'acknowledgment' | 'button_block'
  | 'toggle_called' | 'toggle_visited';

export interface RegistrationField {
  id: string;
  registrationId: string;
  type: FieldType;
  label: string;
  placeholder: string;
  required: number;
  options: string;
  settings: string;
  position: number;
  createdAt: string;
}

export interface RegistrationMediaItem {
  id?: string;
  type: 'image' | 'video' | string;
  url: string;
  filename?: string;
  position?: number;
}

export interface Registration {
  id: string;
  title: string;
  description: string;
  eventDate: string;
  eventTime: string;
  location: string;
  organizer?: string;
  imageUrl: string;
  videoUrl: string;
  maxParticipants: number;
  status: RegistrationStatus;
  publicSlug: string;
  createdBy: string;
  creatorName?: string;
  confirmedCount?: number;
  waitlistCount?: number;
  registrationStart: string;
  registrationEnd: string;
  closedMessage: string;
  mapCoords?: string;
  showLimit?: number;
  showTimer?: number;
  waitlistEnabled?: number;
  maxWaitlist?: number;
  checkinEnabled?: number;
  showMap?: number;
  color?: string;
  theme?: string;
  fields?: RegistrationField[];
  media?: RegistrationMediaItem[];
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationSubmission {
  id: string;
  registrationId: string;
  userId: string | null;
  answers: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  status: 'registered' | 'confirmed' | 'waitlist' | 'cancelled';
  cancelToken: string;
  checkinToken?: string;
  confirmCode?: string;
  position: number;
  userName?: string;
  createdAt: string;
  updatedAt: string;
}

export const FIELD_TYPE_CONFIG: Record<FieldType, { label: string; icon: string; category: 'input' | 'choice' | 'media' | 'layout' }> = {
  // ── Input ──
  text_short: { label: 'Короткий текст', icon: '✏️', category: 'input' },
  text_long: { label: 'Длинный текст', icon: '📄', category: 'input' },
  email: { label: 'Email', icon: '📧', category: 'input' },
  phone: { label: 'Телефон', icon: '📱', category: 'input' },
  number: { label: 'Число', icon: '🔢', category: 'input' },
  date: { label: 'Дата', icon: '📅', category: 'input' },
  datetime: { label: 'Дата и время', icon: '🗓️', category: 'input' },
  time: { label: 'Время', icon: '⏰', category: 'input' },
  slider: { label: 'Ползунок', icon: '🎚️', category: 'input' },
  linear_scale: { label: 'Шкала 1-N', icon: '📊', category: 'input' },
  nps: { label: 'NPS оценка', icon: '📈', category: 'input' },
  color: { label: 'Цвет', icon: '🎨', category: 'input' },
  url: { label: 'Ссылка', icon: '🔗', category: 'input' },
  address: { label: 'Адрес', icon: '📍', category: 'input' },
  // ── Choice ──
  select_single: { label: 'Один вариант', icon: '☐', category: 'choice' },
  select_multi: { label: 'Несколько вариантов', icon: '☑', category: 'choice' },
  dropdown: { label: 'Выпадающий список', icon: '▾', category: 'choice' },
  image_choice: { label: 'Выбор картинкой', icon: '🖼️', category: 'choice' },
  ranking: { label: 'Ранжирование', icon: '↕️', category: 'choice' },
  matrix: { label: 'Матрица', icon: '▦', category: 'choice' },
  checkbox: { label: 'Галочка', icon: '✓', category: 'choice' },
  rating: { label: 'Рейтинг', icon: '⭐', category: 'choice' },
  // ── Media ──
  file: { label: 'Файл', icon: '📎', category: 'media' },
  multi_file: { label: 'Несколько файлов', icon: '📂', category: 'media' },
  signature: { label: 'Подпись', icon: '✍️', category: 'media' },
  // ── Layout ──
  map: { label: 'Карта', icon: '🗺️', category: 'media' },
  heading: { label: 'Заголовок', icon: 'H', category: 'layout' },
  paragraph: { label: 'Параграф', icon: '¶', category: 'layout' },
  divider: { label: 'Разделитель', icon: '—', category: 'layout' },
  page_break: { label: 'Разрыв страницы', icon: '⏸️', category: 'layout' },
  link_block: { label: 'Ссылка', icon: '🔗', category: 'layout' },
  acknowledgment: { label: 'Ознакомлен(а)', icon: '✅', category: 'choice' },
  button_block: { label: 'Кнопка', icon: '🔲', category: 'layout' },
  // ── List toggles (optional, stored in dedicated columns) ──
  toggle_called: { label: 'Обзвон', icon: '📞', category: 'choice' },
  toggle_visited: { label: 'Посещение', icon: '🏠', category: 'choice' },
};

// ── Lists (Списки) ──

export interface ListField {
  id: string;
  listId: string;
  type: FieldType;
  label: string;
  placeholder: string;
  required: number;
  options: string;
  position: number;
  createdAt: string;
}

export interface ListEntry {
  id: string;
  listId: string;
  lastName: string;
  firstName: string;
  patronymic: string;
  phone: string;
  email: string;
  comment: string;
  called: number;
  visited: number;
  pinned: number;
  starred: number;
  deleted: number;
  deletedAt?: string;
  answers: string;
  createdAt: string;
  updatedAt: string;
}

export interface List {
  id: string;
  name: string;
  description: string;
  createdBy: string;
  creatorName?: string;
  fields?: ListField[];
  entries?: ListEntry[];
  entryCount?: number;
  isPublic?: boolean;
  publicSlug?: string;
  createdAt: string;
  updatedAt: string;
}

// ── System Updates (Dashboard changelog) ──

export type SystemUpdateCategory = 'feature' | 'bug' | 'optimization';

export interface SystemUpdate {
  id: string;
  category: SystemUpdateCategory;
  content: string;
  updateDate: string;
  createdBy: string | null;
  createdByName: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SystemUpdateCounts {
  total: number;
  feature: number;
  bug: number;
  optimization: number;
}
