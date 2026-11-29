import { describe, expect, it } from 'vitest';
import {
	MODES,
	changes,
	cleanDomain,
	directoryProblem,
	blockWords,
	domainMatches,
	markBlocked,
	domainProblem,
	homeSummary,
	quotaProblem,
	splitIdentity,
	sourceText,
	validate,
	draftFrom,
	type Draft,
	type Home,
	type RemoteUser
} from './federation';

const base: Draft = {
	mode: 'directory',
	allow: [],
	block: [],
	directory_url: 'https://directory.boson.chat',
	remote_upload_quota: '',
	remote_voice: true,
	moves_in: true,
	moves_out: true
};

describe('domains', () => {
	it('cleans what people paste', () => {
		expect(cleanDomain(' Boson.Chat ')).toBe('boson.chat');
		expect(cleanDomain('https://chat.example.org/path')).toBe('chat.example.org');
		expect(cleanDomain('alice@boson.chat')).toBe('boson.chat');
		expect(cleanDomain('boson.chat.')).toBe('boson.chat');
		expect(cleanDomain('*.Example.org')).toBe('*.example.org');
		expect(cleanDomain('*.*.example.org')).toBe('');
		expect(cleanDomain('localhost')).toBe('');
		expect(cleanDomain('203.0.113.9')).toBe('');
		expect(cleanDomain('not a domain')).toBe('');
	});
	it('says why one can’t be added', () => {
		expect(domainProblem('', [])).toBe('');
		expect(domainProblem('nope', [])).toMatch(/isn’t a domain/);
		expect(domainProblem('Boson.chat', ['boson.chat'])).toMatch(/already listed/);
		expect(domainProblem('boson.chat', [], { name: 'blocklist', list: ['boson.chat'] })).toMatch(/blocklist/);
		expect(domainProblem('boson.chat', [])).toBe('');
	});
});

describe('matching', () => {
	it('covers subdomains with *.', () => {
		expect(domainMatches('*.example.org', 'chat.example.org')).toBe(true);
		expect(domainMatches('*.example.org', 'example.org')).toBe(true);
		expect(domainMatches('*.example.org', 'badexample.org')).toBe(false);
		expect(domainMatches('boson.chat', 'x.boson.chat')).toBe(false);
	});
});

describe('validate', () => {
	it('needs someone on an allowlist', () => {
		expect(validate({ ...base, mode: 'allowlist' }).allow).toMatch(/at least one/);
		expect(validate({ ...base, mode: 'allowlist', allow: ['boson.chat'] })).toEqual({});
	});
	it('refuses a domain on both lists', () => {
		expect(validate({ ...base, allow: ['a.example'], block: ['a.example'] }).block).toMatch(/both/);
	});
	it('checks the directory only in directory mode', () => {
		expect(validate({ ...base, directory_url: 'http://x.example' }).directory_url).toMatch(/https/);
		expect(validate({ ...base, mode: 'open', directory_url: '' })).toEqual({});
		expect(directoryProblem('')).toMatch(/Enter/);
		expect(directoryProblem('https://dir.example.org')).toBe('');
	});
	it('checks the quota', () => {
		expect(quotaProblem('')).toBe('');
		expect(quotaProblem('2 GB')).toBe('');
		expect(quotaProblem('500mib')).toBe('');
		expect(quotaProblem('lots')).toMatch(/size like/);
	});
});

describe('changes', () => {
	it('only sends what changed', () => {
		expect(changes(base, base)).toEqual({});
		expect(
			changes(
				{ ...base, mode: 'open', block: ['x.example'], remote_upload_quota: ' 1GB ', remote_voice: false },
				base
			)
		).toEqual({ mode: 'open', block: ['x.example'], remote_upload_quota: '1GB', remote_voice: false });
	});
	it('sends the account move switches', () => {
		expect(changes({ ...base, moves_in: false }, base)).toEqual({ moves_in: false });
		expect(changes({ ...base, moves_out: false }, base)).toEqual({ moves_out: false });
	});
});

describe('words', () => {
	it('explains every mode with its risk', () => {
		expect(MODES.map((m) => m.value)).toEqual(['off', 'allowlist', 'directory', 'open']);
		for (const m of MODES) expect(m.risk.length).toBeGreaterThan(20);
		expect(MODES.find((m) => m.value === 'directory')?.note).toBe('Default');
	});
	it('names sources', () => {
		expect(sourceText('env', 'FEDERATION_MODE')).toContain('FEDERATION_MODE');
		expect(sourceText('file', '')).toContain('boson.yaml');
		expect(sourceText(undefined, '')).toBe('Built-in default');
	});
	it('summarises the home status', () => {
		const h = (state: Home['state'], ok = true): Home => ({
			state,
			domain: 'example.org',
			checks: [{ id: 'accepts', label: 'x', ok, warn: !ok }],
			checked_at: ''
		});
		expect(homeSummary(h('published')).tone).toBe('ok');
		expect(homeSummary(h('published')).text).toContain('user@example.org');
		expect(homeSummary(h('published', false)).tone).toBe('warn');
		expect(homeSummary(h('missing')).tone).toBe('bad');
		expect(homeSummary(h('off')).tone).toBe('off');
		expect(homeSummary(undefined).title).toBe('Unknown');
	});
	it('splits identities', () => {
		expect(splitIdentity('alice@boson.chat')).toEqual(['alice', 'boson.chat']);
		expect(splitIdentity('weird')).toEqual(['weird', '']);
	});
});

describe('blocking', () => {
	it('says what a block does for this auth', () => {
		const now = blockWords(false);
		expect(now.effect).toContain('dropped from IRC within seconds');
		expect(now.action).toBe('Block and disconnect');
		expect(now.help).toContain('unblocking lets them sign in again');
		const old = blockWords(true);
		expect(old.effect).toContain('stays connected until they disconnect');
		expect(old.action).toBe('Block and end sessions');
	});
	it('marks rows right away, applying until auth agrees', () => {
		const u = (id: string, d: string, blocked = false): RemoteUser => ({
			id,
			identity: `x@${d}`,
			handle: id,
			home_domain: d,
			first_seen_at: '',
			banned: false,
			sessions: 0,
			domain_blocked: blocked
		});
		const list = [
			u('a', 'chat.example.net', true),
			u('b', 'x.example.net', true),
			u('c', 'boson.chat', true)
		];
		const out = markBlocked(list, '*.example.net', false);
		expect(out.map((x) => [x.id, x.domain_blocked, !!x.applying])).toEqual([
			['a', false, true],
			['b', false, true],
			['c', true, false]
		]);
		expect(markBlocked(out, 'boson.chat', true)[2].applying).toBeFalsy();
	});
});

describe('draftFrom (account moves)', () => {
	it('reads moves as on when auth predates them', () => {
		const v = { settings: { ...base, moves_in: undefined, moves_out: false } } as unknown as Parameters<
			typeof draftFrom
		>[0];
		expect(draftFrom(v)).toMatchObject({ moves_in: true, moves_out: false });
	});
});
