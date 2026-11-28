import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const EDITOR_ROOT = process.env.POSTER_EDITOR_ROOT ?? path.resolve(here, '../..');
export const PROJECTS_DIR = process.env.POSTER_PROJECTS_DIR ?? path.join(EDITOR_ROOT, 'projects');
export const TEMPLATES_DIR = process.env.POSTER_TEMPLATES_DIR ?? path.join(EDITOR_ROOT, 'templates');
/** Templates saved by the user (File › Save as template): per user, outside the editor folder, which may be read-only. */
export const USER_TEMPLATES_DIR = process.env.POSTER_USER_TEMPLATES_DIR ?? path.join(os.homedir(), '.poster-studio', 'templates');
export const RESOURCES_DIR = process.env.POSTER_RESOURCES_DIR ?? path.join(EDITOR_ROOT, 'server', 'resources');
export const WEB_DIST = process.env.POSTER_WEB_DIST ?? path.join(EDITOR_ROOT, 'web', 'dist');
export const TRASH_DIR = process.env.POSTER_TRASH_DIR ?? path.join(PROJECTS_DIR, '..', '.trash');

export function templateDirs(): string[] {
  return USER_TEMPLATES_DIR === TEMPLATES_DIR ? [TEMPLATES_DIR] : [USER_TEMPLATES_DIR, TEMPLATES_DIR];
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FILE_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,200}$/;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function projectDir(slug: string): string {
  if (!SLUG_RE.test(slug)) throw new HttpError(400, 'Invalid project name');
  return path.join(PROJECTS_DIR, slug);
}

export function assetPath(slug: string, name: string): string {
  if (!FILE_RE.test(name) || name.includes('..')) throw new HttpError(400, 'Invalid asset name');
  return path.join(projectDir(slug), 'assets', name);
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'poster'
  );
}
