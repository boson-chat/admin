import { api } from './api';
import type { ConfigChange, ConfigKey, ConfigServiceStatus, ConfigValue, ConfigView } from './types';

/**
 * The stack config file as the panel last saw it, shared by the Stack
 * config page, the banner in the shell and the inline editors on the
 * Directory and Stack pages.
 */
class ConfigState {
	view = $state<ConfigView | null>(null);
	error = $state('');
	/** Services' answers after the last save (or the last check). */
	statuses = $state<ConfigServiceStatus[] | null>(null);

	async load() {
		try {
			this.view = await api<ConfigView>('GET', '/config');
			this.error = '';
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		}
		return this.view;
	}

	key(name: string): ConfigKey | undefined {
		return this.view?.keys.find((k) => k.key === name);
	}

	/** Saves a change against the version on screen (If-Match). */
	async save(change: ConfigChange) {
		const etag = this.view?.etag;
		this.view = await api<ConfigView>('PATCH', '/config', change, etag ? { 'If-Match': etag } : undefined);
		return this.view;
	}

	async checkServices() {
		this.statuses = (await api<{ services: ConfigServiceStatus[] }>('GET', '/config/status')).services;
		return this.statuses;
	}
}

export const stackConfig = new ConfigState();

/** Groups of keys on the Stack config page, in order. */
export const configGroups: {
	id: string;
	title: string;
	detail: string;
	prefix: string[];
	/** Keys under prefix edited on another page. */
	except?: string[];
}[] = [
	{
		id: 'admin',
		title: 'Admin panel',
		detail: 'What this panel lists in the directory and which certificates the Stack page watches.',
		prefix: ['admin.']
	},
	{ id: 'network', title: 'Network', detail: 'Shown by every service.', prefix: ['network.'] },
	{
		id: 'voice',
		title: 'Voice rooms',
		detail: 'The rooms the voice server always has, and its limits.',
		prefix: ['voice.']
	},
	{
		id: 'irc',
		title: 'IRC options',
		detail:
			'Read by the Ergo helper, which re-renders ircd.yaml and rehashes Ergo. The plaintext port stays in the file and compose, since the host publishes it. Network channels are edited on the Network settings page.',
		prefix: ['irc.'],
		except: ['irc.channels', 'irc.channel_founder', 'irc.autojoin_guests']
	},
	{
		id: 'webirc',
		title: 'Web gateway',
		detail:
			'What the web client may connect to. It always reaches IRC ports (6660–6669, 6697, 7000, 7070, 9999) and evrd’s 4353 on public servers, and never internal addresses. Changes apply within seconds, without dropping anyone.',
		prefix: ['webirc.']
	},
	{
		id: 'auth',
		title: 'Email and browser access',
		detail:
			'The auth service’s outgoing email and which other sites may call it. The SMTP user and password stay in .env.',
		prefix: ['auth.smtp.', 'auth.cors_allowed_origins']
	}
];

/**
 * Keys another key's value makes moot: while `key` is `value` (in the
 * draft on screen), the field says so. It stays editable: the value is
 * kept and applies again once the other key changes.
 */
export const supersededBy: Record<string, { key: string; value: ConfigValue; note: string }> = {
	'webirc.extra_ports': {
		key: 'webirc.any_port',
		value: true,
		note: 'Not needed while Allow any port is on: every port these could open already is. Kept for when it’s off.'
	}
};

/** Human labels for keys. */
export const keyLabels: Record<string, { label: string; detail?: string }> = {
	'admin.directory_registration': {
		label: 'Directory registration',
		detail:
			'List and edit this network in the boson directory from the Directory page. Off: the page only checks whether it is listed.'
	},
	'admin.directory_hostname': {
		label: 'Hostname to list',
		detail:
			'The public IRC hostname the Directory page lists and checks. Its DNS TXT record proves you run it.'
	},
	'admin.tls_check_hosts': {
		label: 'Certificates to watch',
		detail:
			'One host:port per line, checked every 5 minutes on the Stack page. Add @dial-host:port to connect somewhere else, like irc.example.org:443@traefik:443.'
	},
	'network.name': { label: 'Network name', detail: 'In emails, the IRC welcome and the directory.' },
	'voice.rooms': {
		label: 'Static rooms',
		detail: 'Always there, in this order. A room’s cap overrides the voice quality cap below.'
	},
	'voice.rooms_strict': {
		label: 'Only these rooms',
		detail: 'On: people can’t open rooms beyond these and the ones channel founders add.'
	},
	'voice.max_rooms_per_user': {
		label: 'Rooms per person',
		detail: 'How many rooms one person may open. 0 = none.'
	},
	'voice.max_rooms': {
		label: 'Rooms in total',
		detail: 'The most rooms the server holds at once. 0 = no limit.'
	},
	'voice.max_participants': {
		label: 'People per room',
		detail: 'The most people in one room. 0 = no limit.'
	},
	'voice.max_kbps': {
		label: 'Voice quality cap',
		detail:
			'The most a person sends in kbit/s, in every room without its own cap. People pick Standard (32), High (64) or Music (128) in the app and get whichever is lower. 0 = no cap.'
	},
	'irc.plaintext': {
		label: 'Plaintext IRC',
		detail:
			'Accept unencrypted connections on port 6667 (published on the host by compose). Needs an Ergo restart.'
	},
	'irc.require_sasl_exempt': {
		label: 'Exempt from sign-in',
		detail: 'IPs or CIDRs that may connect without an account while guest access is off. One per line.'
	},
	'irc.websocket': { label: 'Web clients', detail: 'Accept WebSocket connections at wss://IRC_HOST/webirc.' },
	'irc.websocket_origins': {
		label: 'Web client origins',
		detail: 'Websites allowed to open those WebSockets. Empty = any. One per line.'
	},
	'irc.oauthbearer': {
		label: 'Token sign-in',
		detail: 'Let apps sign in to IRC with an auth token (SASL OAUTHBEARER).'
	},
	'irc.persistent_history': {
		label: 'Keep history on disk',
		detail: 'Channel history survives Ergo restarts. Needs an Ergo restart.'
	},
	'irc.history_expire': { label: 'History kept for', detail: 'Like 7d, 30d or 1w. 0 = forever.' },
	'irc.log_level': { label: 'Ergo log level' },
	'irc.channels': { label: 'Network channels' },
	'irc.channel_founder': { label: 'Network channels’ founder' },
	'irc.autojoin_guests': { label: 'Auto-join guests' },
	'irc.roles_poll_seconds': { label: 'Role sync interval', detail: 'Seconds between role checks with auth.' },
	'irc.settings_poll_seconds': {
		label: 'Settings sync interval',
		detail: 'Seconds between checks of auth’s channel and guest settings.'
	},
	'webirc.extra_ports': {
		label: 'Extra ports',
		detail:
			'Other ports web users may connect to, like another bouncer’s. One port or range (8000-8001) per line. Ports below 1024 and databases’, proxies’ and the Docker API’s ports are always refused.'
	},
	'webirc.any_port': {
		label: 'Allow any port',
		detail:
			'Let web users connect to any port from 1024 up, except well-known services’ (databases, proxies, the Docker API…). System ports (below 1024) are never allowed. The gateway can then reach any non-IRC service on those ports, so leave this off unless you need it.'
	},
	'webirc.upstream_allow': {
		label: 'Only these servers',
		detail:
			'If set, web users can only reach these servers, like *.libera.chat. One per line. Empty = any public server.'
	},
	'webirc.upstream_deny': {
		label: 'Never these servers',
		detail: 'Servers web users can never reach, even if allowed above. One per line.'
	},
	'auth.smtp.host': { label: 'SMTP host' },
	'auth.smtp.port': { label: 'SMTP port' },
	'auth.smtp.from': { label: 'From address', detail: 'Like Boson <hi@example.com>.' },
	'auth.smtp.tls': { label: 'SMTP encryption' },
	'auth.nickserv.registration': {
		label: 'Register NickServ accounts on sign-up',
		detail: 'Boson sign-up registers the NickServ account (Atheme services only).'
	},
	'auth.nickserv.signup_message': {
		label: 'NickServ sign-up message',
		detail: 'Shown when Boson sign-up doesn’t register accounts. Empty: register on IRC.'
	},
	'auth.cors_allowed_origins': {
		label: 'Allowed browser origins',
		detail: 'Sites that may sign people in through auth, like your directory’s website. One per line.'
	}
};

export function label(key: string) {
	return keyLabels[key]?.label ?? key;
}

/** Service display names. */
export const serviceNames: Record<string, string> = {
	admin: 'Admin panel',
	auth: 'Auth',
	ergo: 'IRC (Ergo)',
	quicvoiced: 'Voice',
	directory: 'Directory',
	api: 'API',
	files: 'Files',
	webircgateway: 'Web gateway'
};
