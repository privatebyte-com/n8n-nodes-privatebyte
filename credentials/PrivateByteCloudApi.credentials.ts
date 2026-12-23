import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

export class PrivateByteCloudApi implements ICredentialType {
	name = 'privateByteCloudApi';
	displayName = 'PrivateByte Cloud API';
	icon: Icon = 'file:privatebyte.svg';
	documentationUrl = 'https://my.privatebyte.com/account/api-keys';
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Your PrivateByte account API key with scopes for Gateway, Agent Sandboxes, Proxies, or Cloud VPS. Create a scoped key at https://my.privatebyte.com/account/api-keys.',
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};
	test: ICredentialTestRequest = {
		request: { baseURL: 'https://my.privatebyte.com', url: '/api/v1/auth/whoami', method: 'GET' },
	};
}
