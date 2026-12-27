export type Bindings = {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  SITE_NAME?: string;
  SITE_DESCRIPTION?: string;
  SITE_URL?: string;
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD_HASH?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
};

export type PostKind = 'post' | 'page';
export type PostStatus = 'draft' | 'published';

export interface PostRow {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content_html: string;
  cover_url: string;
  kind: PostKind;
  status: PostStatus;
  view_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  description: string;
  created_at: string;
  post_count?: number;
}

export interface TagRow {
  id: number;
  name: string;
  slug: string;
  created_at: string;
  post_count?: number;
}

export interface SettingRow {
  key: string;
  value: string;
}

export interface PublicPost extends PostRow {
  categories: CategoryRow[];
  tags: TagRow[];
}

export interface SiteSettings {
  site_name: string;
  site_description: string;
  site_about: string;
  site_footer: string;
  site_avatar_url: string;
  nav_links: Array<{ label: string; url: string }>;
  social_links: Array<{ label: string; url: string }>;
}

