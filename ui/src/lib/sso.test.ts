import { describe, expect, it } from 'vitest';
import { hasLogtoReset, presetFor, slugify, withLogtoReset } from './sso';

describe('slugify', () => {
	it('makes URL-safe slugs', () => {
		expect(slugify('Acme Okta')).toBe('acme-okta');
		expect(slugify('  Zürich SSO!! ')).toBe('zurich-sso');
		expect(slugify('x'.repeat(50) + ' y')).toHaveLength(40);
	});
});

describe('presetFor', () => {
	it('recognises common providers', () => {
		expect(presetFor('oidc', 'https://accounts.google.com', 'google').id).toBe('google');
		expect(presetFor('oidc', 'https://sso.example.com/realms/boson', 'kc').id).toBe('keycloak');
		expect(presetFor('oidc', 'https://a.example.com/application/o/boson/', 'x').id).toBe('authentik');
		expect(presetFor('saml', 'https://acme.okta.com/app/x/sso/saml/metadata', 'acme').id).toBe('okta');
		expect(presetFor('saml', 'https://login.microsoftonline.com/t/federationmetadata', 'ms').id).toBe(
			'entra'
		);
		expect(presetFor('oidc', 'https://idp.example.com', 'idp').id).toBe('oidc');
	});
});

describe('Logto reset preset', () => {
	it('adds and removes first_screen=reset_password, keeping other params', () => {
		expect(hasLogtoReset(undefined)).toBe(false);
		const on = withLogtoReset({ ui_locales: 'de' }, true);
		expect(on).toEqual({ ui_locales: 'de', first_screen: 'reset_password' });
		expect(hasLogtoReset(on)).toBe(true);
		expect(withLogtoReset(on, false)).toEqual({ ui_locales: 'de' });
		expect(withLogtoReset(undefined, false)).toEqual({});
	});
	it('leaves a different first_screen alone when off', () => {
		expect(withLogtoReset({ first_screen: 'register' }, false)).toEqual({ first_screen: 'register' });
		expect(hasLogtoReset({ first_screen: 'register' })).toBe(false);
	});
	it('doesn’t change the params it was given', () => {
		const p = { first_screen: 'reset_password' };
		withLogtoReset(p, false);
		expect(p).toEqual({ first_screen: 'reset_password' });
	});
});
