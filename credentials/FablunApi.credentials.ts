import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class FablunApi implements ICredentialType {
	name = 'fablunApi';
	displayName = 'Fablun API';
	icon: ICredentialType['icon'] = { light: 'file:../nodes/Fablun/fablun.svg', dark: 'file:../nodes/Fablun/fablun.svg' };
	documentationUrl = 'https://fablun.com/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Fablun API key from https://fablun.com/console#keys — pay-as-you-go from $0.025/s ($0.125/5s) for H3 Pro Video Swap & 19+ AI video/image models.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://fablun.com',
			description: 'Fablun API base URL (default: https://fablun.com).',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl || "https://fablun.com"}}',
			url: '/api/v3/balance',
			method: 'GET',
		},
	};
}
