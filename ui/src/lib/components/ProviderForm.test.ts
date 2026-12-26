import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import type { SSOProvider } from '$lib/types';

const api = vi.hoisted(() => vi.fn());
vi.mock('$lib/api', () => ({ api, isUnsupported: () => false }));
vi.mock('$app/navigation', () => ({ beforeNavigate: () => {}, goto: vi.fn() }));

import ProviderForm from './ProviderForm.svelte';

const base = {
	id: 'idp_1',
	slug: 'logto',
	display_name: 'Example ID',
	enabled: true,
	allow_signup: true,
	trust_email: false,
	has_client_secret: true
};
const oidc = (extra: Partial<NonNullable<SSOProvider['config']['oidc']>> = {}): SSOProvider => ({
	...base,
	kind: 'oidc',
	config: { oidc: { issuer: 'https://id.example/oidc', client_id: 'cid', scopes: ['openid'], ...extra } }
});

type Patch = { config: { oidc?: Record<string, unknown>; saml?: Record<string, unknown> } };
let patches: Patch[] = [];

describe('provider form: password reset', () => {
	beforeEach(() => {
		patches = [];
		api.mockReset();
		api.mockImplementation(async (_m: string, _p: string, body: Patch) => {
			patches.push(body);
			return { provider: oidc() };
		});
	});

	it('saves the reset page URL and the Logto preset, keeping other params', async () => {
		render(ProviderForm, { provider: oidc({ password_reset_params: { ui_locales: 'de' } }) });
		const user = userEvent.setup();
		expect(screen.getByText('ui_locales=de')).toBeTruthy();
		const logto = screen.getByRole('switch', { name: /Logto: open the provider’s reset-password screen/ });
		expect((logto as HTMLInputElement).checked).toBe(false);
		await user.click(logto);
		await user.type(screen.getByRole('textbox', { name: /Reset page URL/ }), ' https://id.example/forgot ');
		await user.click(screen.getByRole('button', { name: 'Save changes' }));
		expect(patches[0].config.oidc).toMatchObject({
			password_reset_url: 'https://id.example/forgot',
			password_reset_params: { ui_locales: 'de', first_screen: 'reset_password' }
		});
	});

	it('clears them: no URL key (the panel sends it as null) and the preset removed', async () => {
		render(ProviderForm, {
			provider: oidc({
				password_reset_url: 'https://id.example/forgot',
				password_reset_params: { first_screen: 'reset_password' }
			})
		});
		const user = userEvent.setup();
		const logto = screen.getByRole('switch', { name: /Logto/ });
		expect((logto as HTMLInputElement).checked).toBe(true);
		await user.click(logto);
		await user.clear(screen.getByRole('textbox', { name: /Reset page URL/ }));
		await user.click(screen.getByRole('button', { name: 'Save changes' }));
		expect(patches[0].config.oidc).not.toHaveProperty('password_reset_url');
		expect(patches[0].config.oidc?.password_reset_params).toEqual({});
	});

	it('SAML: a reset page URL only, no Logto preset', async () => {
		render(ProviderForm, {
			provider: {
				...base,
				kind: 'saml',
				config: {
					saml: {
						idp_metadata_url: 'https://id.example/md',
						attribute_map: {},
						password_reset_url: 'https://id.example/reset'
					}
				}
			}
		});
		expect(screen.queryByRole('switch', { name: /Logto/ })).toBeNull();
		expect(
			screen.getByText(/the email only tells people to reset their password with the provider/)
		).toBeTruthy();
		await userEvent.setup().click(screen.getByRole('button', { name: 'Save changes' }));
		expect(patches[0].config.saml).toMatchObject({ password_reset_url: 'https://id.example/reset' });
		expect(patches[0].config.saml).not.toHaveProperty('password_reset_params');
	});
});
