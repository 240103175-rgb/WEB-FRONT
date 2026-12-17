// Real git (no fakes): worktree isolation, protected branches and the secret guard.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GitWorktrees } from '../src/adapters.ts';

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
let repo: string;
let wt: GitWorktrees;

beforeAll(() => {
  const root = mkdtempSync(join(tmpdir(), 'orch-git-'));
  const origin = join(root, 'origin.git');
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  repo = join(root, 'repo');
  git(root, 'clone', '-q', origin, repo);
  git(repo, 'config', 'user.email', 'ci@example.com');
  git(repo, 'config', 'user.name', 'ci');
  git(repo, 'checkout', '-q', '-b', 'main');
  writeFileSync(join(repo, 'README.md'), 'hi\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');
  git(repo, 'push', '-q', 'origin', 'main');
  wt = new GitWorktrees(repo, join(root, 'wt'));
});

describe('GitWorktrees (real git)', () => {
  it('creates an isolated worktree from origin/main, commits there and pushes only that branch', async () => {
    const path = await wt.createWorktree('feat/7-notes', 'main');
    git(path, 'config', 'user.email', 'ci@example.com');
    git(path, 'config', 'user.name', 'ci');
    writeFileSync(join(path, 'notes.ts'), 'export const n = 1;\n');
    expect(await wt.commitAll(path, 'feat: notes\n\nRefs #7')).toBe(true);
    expect(await wt.commitAll(path, 'nothing')).toBe(false);
    expect(git(repo, 'status', '--porcelain')).toBe(''); // main checkout untouched
    await wt.push(path, 'feat/7-notes');
    expect(git(repo, 'ls-remote', '--heads', 'origin')).toContain('refs/heads/feat/7-notes');
    expect(await wt.diff(path, 'main')).toContain('notes.ts');
  });

  it('refuses protected branches and secret files', async () => {
    await expect(wt.createWorktree('main', 'main')).rejects.toThrow(/protected/);
    const path = await wt.createWorktree('fix/8-leak', 'main');
    await expect(wt.push(path, 'main')).rejects.toThrow(/refusing/);
    writeFileSync(join(path, '.env'), 'SECRET=1\n');
    await expect(wt.commitAll(path, 'oops')).rejects.toThrow(/secret/);
  });
});
